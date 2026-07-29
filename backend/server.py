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
from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout, CheckoutSessionRequest, CheckoutSessionResponse, CheckoutStatusResponse,
)

import market
import experts as experts_mod
import etfs as etfs_mod

# ---------------- DB ----------------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
STRIPE_API_KEY = os.environ["STRIPE_API_KEY"]
MODEL = ("openai", "gpt-5.4")

MIN_TOPUP = 1.0
MAX_TOPUP = 10000.0
TRADE_FEE_RATE = 0.02  # 2% fee on every trade
AUTOPILOT_ACCESS_COST = 20.0  # one-time access fee for the expert/autopilot team
RISK_LEVELS = {"aggressive", "balanced", "cautious"}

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
           "wallet_balance": 0.0, "risk": "balanced", "autopilot_access": False,
           "created_at": datetime.now(timezone.utc).isoformat()}
    res = await db.users.insert_one(doc)
    token = create_access_token(str(res.inserted_id), email)
    set_auth_cookie(response, token)
    return {"id": str(res.inserted_id), "name": body.name, "email": email, "token": token,
            "watchlist": doc["watchlist"], "wallet_balance": 0.0, "risk": "balanced",
            "autopilot_access": False}


@api.post("/auth/login")
async def login(body: LoginInput, response: Response):
    email = body.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(str(user["_id"]), email)
    set_auth_cookie(response, token)
    return {"id": str(user["_id"]), "name": user.get("name"), "email": email, "token": token,
            "watchlist": user.get("watchlist", []),
            "wallet_balance": user.get("wallet_balance", 0.0), "risk": user.get("risk", "balanced"),
            "autopilot_access": user.get("autopilot_access", False)}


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


@api.get("/macro")
async def macro():
    m = await market.macro_cached()
    coins = await market.coins_cached()
    by = {c["symbol"]: c for c in coins}
    btc = by.get("BTC", {}).get("change_24h")
    eth = by.get("ETH", {}).get("change_24h")
    return {
        "market": m,
        "derivatives": await market.deriv_cached(),
        "etfs": etfs_mod.etf_bias(btc, eth),
    }


@api.get("/trending")
async def trending():
    return await market.trending_cached()


@api.get("/news")
async def news():
    return await market.news_cached()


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
async def list_experts(user: dict = Depends(get_current_user)):
    return {
        "experts": list(experts_mod.EXPERTS.values()),
        "autopilot_access": user.get("autopilot_access", False),
        "autopilot_cost": AUTOPILOT_ACCESS_COST,
    }


@api.post("/autopilot/purchase")
async def purchase_autopilot(user: dict = Depends(get_current_user)):
    if user.get("autopilot_access"):
        return {"autopilot_access": True, "balance": round(user.get("wallet_balance", 0.0), 2)}
    current_balance = float(user.get("wallet_balance", 0) or 0)
    if current_balance < AUTOPILOT_ACCESS_COST:
        raise HTTPException(status_code=400, detail=f"Insufficient balance for autopilot access (${AUTOPILOT_ACCESS_COST:.0f})")
    await db.users.update_one({"_id": ObjectId(user["id"])}, {
        "$inc": {"wallet_balance": -AUTOPILOT_ACCESS_COST},
        "$set": {"autopilot_access": True}
    })
    return {"autopilot_access": True, "balance": round(current_balance - AUTOPILOT_ACCESS_COST, 2)}


@api.get("/experts/{expert_id}/history")
async def expert_history(expert_id: str, user: dict = Depends(get_current_user)):
    if not user.get("autopilot_access"):
        raise HTTPException(status_code=403, detail="Autopilot access required")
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
    if not user.get("autopilot_access"):
        raise HTTPException(status_code=403, detail="Autopilot access required")
    if expert_id not in experts_mod.EXPERTS:
        raise HTTPException(status_code=404, detail="Expert not found")

    history = await db.chats.find(
        {"user_id": user["id"], "expert_id": expert_id}, {"_id": 0, "role": 1, "content": 1}
    ).sort("ts", 1).to_list(20)

    context = await _market_context(body.coin_id)
    macro = await market.macro_cached()
    fg = macro.get("fear_greed")
    macro_line = (
        f"MACRO: total mcap ${macro.get('total_market_cap',0):,.0f} "
        f"({macro.get('market_cap_change_24h',0)}% 24h), BTC dominance {macro.get('btc_dominance')}%, "
        f"Fear & Greed {fg} ({macro.get('fear_greed_label')})." if macro else ""
    )
    capital = float(user.get("wallet_balance", 0) or 0)
    risk = user.get("risk", "balanced")
    money_line = (
        f"AUTHORIZED CAPITAL: ${capital:,.2f}. RISK LEVEL: {risk}. "
        "Size every call in dollars against this capital and risk. Never exceed it."
    )
    convo = "\n".join(f"{'User' if m['role']=='user' else 'You'}: {m['content']}" for m in history[-8:])
    prompt = (
        f"LIVE MARKET DATA (real-time):\n{context}\n{macro_line}\n{money_line}\n\n"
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


# ---------------- Lightning trades (up/down paper trading) ----------------
class TradeInput(BaseModel):
    coin_id: str
    timeframe: str  # "15m" or "60m"
    side: str       # "CALL" or "PUT"
    stake: float


PAYOUT_MULT = 1.8  # 80% profit on a win


@api.post("/trades")
async def place_trade(body: TradeInput, user: dict = Depends(get_current_user)):
    if body.coin_id not in market.FOCUS:
        raise HTTPException(status_code=400, detail="Unsupported asset")
    if body.side not in ("CALL", "PUT"):
        raise HTTPException(status_code=400, detail="Invalid side")
    if body.timeframe not in ("15m", "30m", "45m", "60m"):
        raise HTTPException(status_code=400, detail="Invalid timeframe")
    stake = round(float(body.stake), 2)
    if stake < 1:
        raise HTTPException(status_code=400, detail="Minimum stake is $1")

    doc = await db.users.find_one({"_id": ObjectId(user["id"])})
    balance = float(doc.get("wallet_balance", 0) or 0)
    fee = round(stake * TRADE_FEE_RATE, 2)
    total_cost = round(stake + fee, 2)
    if total_cost > balance:
        raise HTTPException(status_code=400, detail="Insufficient balance — top up your wallet")

    coins = await market.coins_cached()
    c = next((x for x in coins if x["id"] == body.coin_id), None)
    if not c or not c.get("price"):
        raise HTTPException(status_code=503, detail="Price unavailable right now, try again")
    entry_price = float(c["price"])

    prob = None
    try:
        intr = await market.intraday_cached()
        ic = next((x for x in intr if x["id"] == body.coin_id), None)
        pred = ic and ic["predictions"].get(body.timeframe)
        prob = pred and pred.get("surge_prob")
    except Exception:
        pass

    mins = {"15m": 15, "30m": 30, "45m": 45, "60m": 60}[body.timeframe]
    now = datetime.now(timezone.utc)
    trade = {
        "user_id": user["id"], "coin_id": body.coin_id, "symbol": c["symbol"],
        "timeframe": body.timeframe, "side": body.side, "stake": stake,
        "fee": fee, "total_cost": total_cost,
        "entry_price": entry_price, "prob": prob, "payout_mult": PAYOUT_MULT,
        "status": "open", "created_at": now.isoformat(),
        "expiry_ts": int(now.timestamp()) + mins * 60,
        "resolve_price": None, "resolved_at": None,
    }
    await db.users.update_one({"_id": ObjectId(user["id"])}, {"$inc": {"wallet_balance": -total_cost}})
    res = await db.trades.insert_one(trade)
    trade["id"] = str(res.inserted_id)
    trade.pop("_id", None)
    new_balance = round(balance - total_cost, 2)
    return {"trade": trade, "balance": new_balance}


@api.get("/trades")
async def list_trades(user: dict = Depends(get_current_user)):
    docs = await db.trades.find({"user_id": user["id"]}).sort("created_at", -1).to_list(100)
    for d in docs:
        d["id"] = str(d.pop("_id"))
    return docs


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


# ---------------- Settings ----------------
class SettingsInput(BaseModel):
    risk: str


@api.post("/settings")
async def update_settings(body: SettingsInput, user: dict = Depends(get_current_user)):
    if body.risk not in RISK_LEVELS:
        raise HTTPException(status_code=400, detail="Invalid risk level")
    await db.users.update_one({"_id": ObjectId(user["id"])}, {"$set": {"risk": body.risk}})
    return {"risk": body.risk}


# ---------------- Wallet + Payments (Stripe) ----------------
class CheckoutInput(BaseModel):
    amount: float
    origin_url: str


@api.get("/wallet")
async def get_wallet(user: dict = Depends(get_current_user)):
    doc = await db.users.find_one({"_id": ObjectId(user["id"])})
    txns = await db.payment_transactions.find(
        {"user_id": user["id"]}, {"_id": 0, "session_id": 1, "amount": 1, "currency": 1,
                                   "payment_status": 1, "status": 1, "created_at": 1}
    ).sort("created_at", -1).to_list(50)
    return {"balance": round(doc.get("wallet_balance", 0.0), 2), "risk": doc.get("risk", "balanced"),
            "transactions": txns}


@api.post("/payments/checkout/session")
async def create_checkout(body: CheckoutInput, request: Request, user: dict = Depends(get_current_user)):
    amount = round(float(body.amount), 2)
    if amount < MIN_TOPUP or amount > MAX_TOPUP:
        raise HTTPException(status_code=400, detail=f"Amount must be between ${MIN_TOPUP:.0f} and ${MAX_TOPUP:.0f}")

    origin = body.origin_url.rstrip("/")
    success_url = f"{origin}/wallet?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}/wallet"
    host_url = str(request.base_url)
    webhook_url = f"{host_url}api/webhook/stripe"
    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)

    metadata = {"user_id": user["id"], "email": user["email"], "purpose": "wallet_topup"}
    req = CheckoutSessionRequest(
        amount=amount, currency="usd", success_url=success_url, cancel_url=cancel_url,
        metadata=metadata, payment_methods=["card", "cashapp"],
    )
    try:
        session: CheckoutSessionResponse = await stripe.create_checkout_session(req)
    except Exception as e:
        logger.warning(f"cashapp checkout failed ({e}); retrying card-only")
        req.payment_methods = ["card"]
        session = await stripe.create_checkout_session(req)

    await db.payment_transactions.insert_one({
        "session_id": session.session_id, "user_id": user["id"], "email": user["email"],
        "amount": amount, "currency": "usd", "metadata": metadata,
        "status": "initiated", "payment_status": "pending", "credited": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"url": session.url, "session_id": session.session_id}


async def _credit_if_paid(session_id: str, status: CheckoutStatusResponse):
    """Idempotently credit the user's wallet once payment is confirmed paid."""
    txn = await db.payment_transactions.find_one({"session_id": session_id})
    if not txn:
        return
    updates = {"status": status.status, "payment_status": status.payment_status}
    if status.payment_status == "paid" and not txn.get("credited"):
        amount = status.amount_total / 100.0
        res = await db.payment_transactions.update_one(
            {"session_id": session_id, "credited": {"$ne": True}},
            {"$set": {**updates, "credited": True}})
        if res.modified_count == 1:
            await db.users.update_one({"_id": ObjectId(txn["user_id"])},
                                      {"$inc": {"wallet_balance": amount}})
    else:
        await db.payment_transactions.update_one({"session_id": session_id}, {"$set": updates})


@api.get("/payments/checkout/status/{session_id}")
async def checkout_status(session_id: str, request: Request, user: dict = Depends(get_current_user)):
    host_url = str(request.base_url)
    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=f"{host_url}api/webhook/stripe")
    status: CheckoutStatusResponse = await stripe.get_checkout_status(session_id)
    await _credit_if_paid(session_id, status)
    doc = await db.users.find_one({"_id": ObjectId(user["id"])})
    return {"status": status.status, "payment_status": status.payment_status,
            "amount_total": status.amount_total, "currency": status.currency,
            "balance": round(doc.get("wallet_balance", 0.0), 2)}


@api.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    sig = request.headers.get("Stripe-Signature")
    host_url = str(request.base_url)
    stripe = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=f"{host_url}api/webhook/stripe")
    try:
        event = await stripe.handle_webhook(body, sig)
    except Exception as e:
        logger.error(f"stripe webhook error: {e}")
        raise HTTPException(status_code=400, detail="Invalid webhook")
    if event.session_id and event.payment_status == "paid":
        txn = await db.payment_transactions.find_one({"session_id": event.session_id})
        if txn and not txn.get("credited"):
            res = await db.payment_transactions.update_one(
                {"session_id": event.session_id, "credited": {"$ne": True}},
                {"$set": {"payment_status": "paid", "status": "complete", "credited": True}})
            if res.modified_count == 1:
                await db.users.update_one({"_id": ObjectId(txn["user_id"])},
                                          {"$inc": {"wallet_balance": txn["amount"]}})
    return {"received": True}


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
            "wallet_balance": 0.0, "risk": "balanced", "autopilot_access": False,
            "created_at": datetime.now(timezone.utc).isoformat()})
    elif not verify_password(admin_pw, existing["password_hash"]):
        await db.users.update_one({"email": admin_email},
                                  {"$set": {"password_hash": hash_password(admin_pw)}})
    import asyncio
    asyncio.create_task(market.refresh_loop())
    asyncio.create_task(resolve_trades_loop())


async def resolve_trades_loop():
    """Settle expired up/down trades against live price and pay out winners."""
    import asyncio
    while True:
        await asyncio.sleep(20)
        try:
            now_ts = int(datetime.now(timezone.utc).timestamp())
            open_trades = await db.trades.find(
                {"status": "open", "expiry_ts": {"$lte": now_ts}}).to_list(200)
            if not open_trades:
                continue
            coins = await market.coins_cached()
            price_by = {c["id"]: c.get("price") for c in coins}
            for t in open_trades:
                price = price_by.get(t["coin_id"])
                if not price:
                    continue
                won = (t["side"] == "CALL" and price > t["entry_price"]) or \
                      (t["side"] == "PUT" and price < t["entry_price"])
                payout = round(t["stake"] * t["payout_mult"], 2) if won else 0.0
                res = await db.trades.update_one(
                    {"_id": t["_id"], "status": "open"},
                    {"$set": {"status": "won" if won else "lost", "resolve_price": price,
                              "payout": payout, "resolved_at": datetime.now(timezone.utc).isoformat()}})
                if res.modified_count == 1 and payout > 0:
                    await db.users.update_one({"_id": ObjectId(t["user_id"])},
                                              {"$inc": {"wallet_balance": payout}})
        except Exception as e:
            logger.error(f"trade resolver error: {e}")


@app.on_event("shutdown")
async def shutdown():
    client.close()
