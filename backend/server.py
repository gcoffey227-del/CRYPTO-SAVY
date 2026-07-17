from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import time
import logging
import json
import bcrypt
import jwt
from datetime import datetime, timezone, timedelta
from typing import Optional, Annotated, List

from fastapi import FastAPI, APIRouter, Request, Response, HTTPException, Depends
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from bson import ObjectId
from pydantic import BaseModel, Field, EmailStr, BeforeValidator

from emergentintegrations.llm.chat import LlmChat, UserMessage

import market
import experts as experts_mod

# ---------------- DB ----------------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
MODEL = ("openai", "gpt-5.4")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("surge")

app = FastAPI()
api = APIRouter(prefix="/api")

PyObjectId = Annotated[str, BeforeValidator(str)]


# ---------------- Auth helpers ----------------
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email,
               "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "access"}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user["id"] = str(user["_id"])
        user.pop("_id", None)
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


# ---------------- Models ----------------
class RegisterInput(BaseModel):
    name: str
    email: EmailStr
    password: str


class LoginInput(BaseModel):
    email: EmailStr
    password: str


class ChatInput(BaseModel):
    message: str
    coin_id: Optional[str] = None


def set_auth_cookie(response: Response, token: str):
    response.set_cookie(key="access_token", value=token, httponly=True,
                        secure=True, samesite="none", max_age=604800, path="/")


# ---------------- Auth routes ----------------
@api.post("/auth/register")
async def register(body: RegisterInput, response: Response):
    email = body.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")
    doc = {"name": body.name, "email": email, "password_hash": hash_password(body.password),
           "role": "user", "watchlist": ["bitcoin", "ethereum", "solana"],
           "created_at": datetime.now(timezone.utc).isoformat()}
    res = await db.users.insert_one(doc)
    token = create_access_token(str(res.inserted_id), email)
    set_auth_cookie(response, token)
    return {"id": str(res.inserted_id), "name": body.name, "email": email, "token": token,
            "watchlist": doc["watchlist"]}


@api.post("/auth/login")
async def login(body: LoginInput, response: Response):
    email = body.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(str(user["_id"]), email)
    set_auth_cookie(response, token)
    return {"id": str(user["_id"]), "name": user.get("name"), "email": email, "token": token,
            "watchlist": user.get("watchlist", [])}


@api.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/")
    return {"ok": True}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user


# ---------------- Market routes ----------------
@api.get("/market/coins")
async def get_coins():
    return await market.coins_cached()


@api.get("/market/coin/{coin_id}")
async def get_coin(coin_id: str):
    return await market.fetch_coin_detail(coin_id)


@api.get("/intraday")
async def intraday():
    return {"generated_at": datetime.now(timezone.utc).isoformat(),
            "coins": await market.intraday_cached()}


@api.get("/predictions")
async def predictions():
    coins = await market.coins_cached()
    ranked = sorted(coins, key=lambda c: c["indicators"]["surge_score"], reverse=True)
    top = ranked[:6]
    ai = await _predictions_ai_summary(top)
    return {"generated_at": datetime.now(timezone.utc).isoformat(),
            "top": top, "all": ranked, "ai_summary": ai}


_pred_cache = {"ts": 0, "data": None, "key": None}


async def _predictions_ai_summary(top):
    key = ",".join(f"{c['symbol']}{c['indicators']['surge_score']}" for c in top)
    now = time.time()
    if _pred_cache["data"] and _pred_cache["key"] == key and now - _pred_cache["ts"] < 300:
        return _pred_cache["data"]
    lines = [
        f"{c['symbol']} ({c['name']}): price ${c['price']}, 1h {c['change_1h']}%, "
        f"24h {c['change_24h']}%, 7d {c['change_7d']}%, RSI {c['indicators']['rsi']}, "
        f"momentum {c['indicators']['momentum']}%, SMA {c['indicators']['sma_signal']}, "
        f"surge score {c['indicators']['surge_score']}/100 ({c['indicators']['signal']})"
        for c in top
    ]
    prompt = (
        "Here is live technical data for the top surge candidates right now:\n"
        + "\n".join(lines)
        + "\n\nWrite a punchy 3-4 sentence market brief on what is most likely to surge next and "
        "why, referencing the numbers. Then list the single strongest pick. Be concise, no emojis."
    )
    try:
        chat = LlmChat(api_key=EMERGENT_LLM_KEY, session_id=f"pred-{int(now)}",
                       system_message=experts_mod.RULES).with_model(*MODEL)
        text = await chat.send_message(UserMessage(text=prompt))
    except Exception as e:
        logger.error(f"AI summary failed: {e}")
        text = "Live AI brief temporarily unavailable. Rankings below are from technical signals."
    _pred_cache.update({"ts": now, "data": text, "key": key})
    return text


# ---------------- Experts routes ----------------
@api.get("/experts")
async def list_experts():
    return list(experts_mod.EXPERTS.values())


@api.get("/experts/{expert_id}/history")
async def expert_history(expert_id: str, user: dict = Depends(get_current_user)):
    docs = await db.chats.find(
        {"user_id": user["id"], "expert_id": expert_id}, {"_id": 0}
    ).sort("ts", 1).to_list(200)
    return docs


async def _market_context(coin_id: Optional[str]):
    coins = await market.coins_cached()
    if coin_id:
        c = next((x for x in coins if x["id"] == coin_id), None)
        if c:
            i = c["indicators"]
            return (f"FOCUS COIN {c['symbol']} ({c['name']}): price ${c['price']}, "
                    f"1h {c['change_1h']}%, 24h {c['change_24h']}%, 7d {c['change_7d']}%, "
                    f"RSI {i['rsi']}, momentum {i['momentum']}%, volatility {i['volatility']}%, "
                    f"SMA {i['sma_signal']}, surge score {i['surge_score']}/100 ({i['signal']}).")
    ranked = sorted(coins, key=lambda c: c["indicators"]["surge_score"], reverse=True)[:8]
    return "TOP SURGE CANDIDATES RIGHT NOW: " + "; ".join(
        f"{c['symbol']} score {c['indicators']['surge_score']} ({c['indicators']['signal']}), "
        f"24h {c['change_24h']}%, RSI {c['indicators']['rsi']}" for c in ranked)


@api.post("/experts/{expert_id}/chat")
async def expert_chat(expert_id: str, body: ChatInput, user: dict = Depends(get_current_user)):
    if expert_id not in experts_mod.EXPERTS:
        raise HTTPException(status_code=404, detail="Expert not found")

    history = await db.chats.find(
        {"user_id": user["id"], "expert_id": expert_id}, {"_id": 0, "role": 1, "content": 1}
    ).sort("ts", 1).to_list(20)

    context = await _market_context(body.coin_id)
    convo = "\n".join(f"{'User' if m['role']=='user' else 'You'}: {m['content']}" for m in history[-8:])
    prompt = (
        f"LIVE MARKET DATA (real-time):\n{context}\n\n"
        + (f"RECENT CONVERSATION:\n{convo}\n\n" if convo else "")
        + f"User asks: {body.message}"
    )

    try:
        chat = LlmChat(api_key=EMERGENT_LLM_KEY, session_id=f"{user['id']}-{expert_id}",
                       system_message=experts_mod.build_system_message(expert_id)).with_model(*MODEL)
        reply = await chat.send_message(UserMessage(text=prompt))
    except Exception as e:
        logger.error(f"expert chat failed: {e}")
        raise HTTPException(status_code=500, detail="AI analyst is unavailable right now.")

    ts = datetime.now(timezone.utc).isoformat()
    await db.chats.insert_many([
        {"user_id": user["id"], "expert_id": expert_id, "role": "user",
         "content": body.message, "coin_id": body.coin_id, "ts": ts},
        {"user_id": user["id"], "expert_id": expert_id, "role": "assistant",
         "content": reply, "coin_id": body.coin_id, "ts": ts},
    ])
    return {"reply": reply, "ts": ts}


# ---------------- Watchlist ----------------
class WatchInput(BaseModel):
    coin_id: str


@api.get("/watchlist")
async def get_watchlist(user: dict = Depends(get_current_user)):
    doc = await db.users.find_one({"_id": ObjectId(user["id"])})
    ids = doc.get("watchlist", [])
    coins = await market.coins_cached()
    return [c for c in coins if c["id"] in ids]


@api.post("/watchlist/toggle")
async def toggle_watchlist(body: WatchInput, user: dict = Depends(get_current_user)):
    doc = await db.users.find_one({"_id": ObjectId(user["id"])})
    wl = doc.get("watchlist", [])
    if body.coin_id in wl:
        wl.remove(body.coin_id)
    else:
        wl.append(body.coin_id)
    await db.users.update_one({"_id": ObjectId(user["id"])}, {"$set": {"watchlist": wl}})
    return {"watchlist": wl}


@api.get("/")
async def root():
    return {"message": "Surge AI API"}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    admin_email = os.environ["ADMIN_EMAIL"].lower()
    admin_pw = os.environ["ADMIN_PASSWORD"]
    existing = await db.users.find_one({"email": admin_email})
    if existing is None:
        await db.users.insert_one({
            "name": "Demo Trader", "email": admin_email,
            "password_hash": hash_password(admin_pw), "role": "admin",
            "watchlist": ["bitcoin", "ethereum", "solana"],
            "created_at": datetime.now(timezone.utc).isoformat()})
    elif not verify_password(admin_pw, existing["password_hash"]):
        await db.users.update_one({"email": admin_email},
                                  {"$set": {"password_hash": hash_password(admin_pw)}})
    import asyncio
    asyncio.create_task(market.refresh_loop())


@app.on_event("shutdown")
async def shutdown():
    client.close()
