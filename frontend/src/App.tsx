import React, { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { api } from "./lib/api";
import type { ProviderStatus } from "./types/api";
import { SplashScreen } from "./components/SplashScreen";
import { AppShell } from "./components/AppShell";
import { ToastProvider } from "./components/ToastContext";
import { VisualPrefsProvider } from "./components/VisualPrefsContext";
import { ThemeProvider } from "./components/ThemeContext";
import { OverviewPage } from "./pages/OverviewPage";
import { NewRunPage } from "./pages/NewRunPage";
import { FactoryRunPage } from "./pages/FactoryRunPage";
import { AgentsPage } from "./pages/AgentsPage";
import { AgentDetailPage } from "./pages/AgentDetailPage";
import { KnowledgePage } from "./pages/KnowledgePage";
import { EvaluationsPage } from "./pages/EvaluationsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { HistoryPage } from "./pages/HistoryPage";
import { SettingsPage } from "./pages/SettingsPage";

export const App: React.FC = () => {
  const [splashDone, setSplashDone] = useState(false);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [backendOnline, setBackendOnline] = useState(false);

  const handleSplashComplete = useCallback(() => {
    setSplashDone(true);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.getHealth(), api.getProviderStatuses()])
      .then(([health, provs]) => {
        if (!active) return;
        setBackendOnline(health.status === "ok");
        setProviders(provs);
      })
      .catch(() => {
        if (!active) return;
        setBackendOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <ThemeProvider>
      <VisualPrefsProvider>
        <ToastProvider>
        <BrowserRouter>
        {!splashDone && <SplashScreen onComplete={handleSplashComplete} />}
        <Routes>
          <Route
            element={<AppShell providers={providers} backendOnline={backendOnline} />}
          >
            <Route path="/" element={<OverviewPage />} />
            <Route path="/forge" element={<NewRunPage />} />
            <Route path="/forge/:runId" element={<NewRunPage />} />
            <Route path="/factory-run" element={<FactoryRunPage />} />
            <Route path="/factory-run/:runId" element={<FactoryRunPage />} />
            <Route path="/run-inspector" element={<FactoryRunPage />} />
            <Route path="/run-inspector/:runId" element={<FactoryRunPage />} />
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/agents/:agentId" element={<AgentDetailPage />} />
            <Route path="/knowledge" element={<KnowledgePage />} />
            <Route path="/rag-inspector" element={<KnowledgePage />} />
            <Route path="/evaluations" element={<EvaluationsPage />} />
            <Route path="/evaluations/:runId" element={<EvaluationsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/reports/:runId" element={<ReportsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
        </Routes>
        </BrowserRouter>
        </ToastProvider>
      </VisualPrefsProvider>
    </ThemeProvider>
  );
};

export default App;
