import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { Layout } from "@/components/Layout";
import { Center } from "@/pages/Dashboard";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Predictions from "@/pages/Predictions";
import Intraday from "@/pages/Intraday";
import Macro from "@/pages/Macro";
import Wallet from "@/pages/Wallet";
import Easy from "@/pages/Easy";
import Experts from "@/pages/Experts";
import CoinDetail from "@/pages/CoinDetail";

function Protected({ children }) {
  const { user } = useAuth();
  if (user === null) return <Center />;
  if (!user) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

function App() {
  return (
    <div className="App">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<Protected><Dashboard /></Protected>} />
            <Route path="/easy" element={<Protected><Easy /></Protected>} />
            <Route path="/predictions" element={<Protected><Predictions /></Protected>} />
            <Route path="/signals" element={<Protected><Intraday /></Protected>} />
            <Route path="/macro" element={<Protected><Macro /></Protected>} />
            <Route path="/wallet" element={<Protected><Wallet /></Protected>} />
            <Route path="/experts" element={<Protected><Experts /></Protected>} />
            <Route path="/coin/:id" element={<Protected><CoinDetail /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="top-right" theme="dark" />
      </AuthProvider>
    </div>
  );
}

export default App;
