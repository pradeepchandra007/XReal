import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Properties from './pages/Properties'
import Employees from './pages/Agents'
import AgentsList from './pages/AgentsList'
import Users from './pages/Users'
import Inquiries from './pages/Inquiries'
import ContactMessages from './pages/ContactMessages'
import Plans from './pages/Plans'
import GeoUsage from './pages/GeoUsage'

function AppRoutes() {
  const { session, role, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#1A2B4A] border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const defaultPath = role === 'agent' ? '/properties' : '/dashboard'

  return (
    <Routes>
      <Route path="/login" element={session ? <Navigate to={defaultPath} replace /> : <Login />} />
      <Route path="/" element={session ? <Layout /> : <Navigate to="/login" replace />}>
        <Route index element={<Navigate to={defaultPath} replace />} />
        <Route path="dashboard" element={
          role === 'agent'
            ? <Navigate to="/properties" replace />
            : <Dashboard />
        } />
        <Route path="properties" element={<Properties />} />
        <Route path="employees" element={
          role === 'employee' || role === 'agent'
            ? <Navigate to={defaultPath} replace />
            : <Employees />
        } />
        <Route path="agents" element={
          role === 'employee' || role === 'agent'
            ? <Navigate to={defaultPath} replace />
            : <AgentsList />
        } />
        <Route path="users" element={
          role === 'agent'
            ? <Navigate to="/properties" replace />
            : <Users />
        } />
        <Route path="inquiries" element={
          role === 'agent'
            ? <Navigate to="/properties" replace />
            : <Inquiries />
        } />
        <Route path="messages" element={
          role === 'agent'
            ? <Navigate to={defaultPath} replace />
            : <ContactMessages />
        } />
        <Route path="plans" element={
          role === 'employee' || role === 'agent'
            ? <Navigate to={defaultPath} replace />
            : <Plans />
        } />
        <Route path="geo-usage" element={
          role === 'admin' ? <GeoUsage /> : <Navigate to={defaultPath} replace />
        } />
      </Route>
      <Route path="*" element={<Navigate to={session ? defaultPath : '/login'} replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
