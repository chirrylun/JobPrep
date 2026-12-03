import { Navigate, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Start from './pages/Start'
import Welcome from './pages/Welcome'
import Login from './pages/Login'
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import AppLayout from './app/AppLayout'
import AppHome from './app/Home'
import Placeholder from './app/Placeholder'
import SwitchRole from './app/SwitchRole'
import ProfilePage from './app/ProfilePage'
import AdminPage from './admin/AdminPage'
import BillingPage from './app/BillingPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/start" element={<Start />} />
      <Route path="/login" element={<Login />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/welcome" element={<Welcome />} />

      <Route path="/app/switch/:role" element={<SwitchRole />} />
      <Route path="/app" element={<AppLayout />}>
        <Route index element={<AppHome />} />
        <Route path="practise" element={<Placeholder slug="practise" />} />
        <Route path="tests" element={<Placeholder slug="tests" />} />
        <Route path="tests/new" element={<Placeholder slug="new-test" />} />
        <Route path="progress" element={<Placeholder slug="progress" />} />
        <Route path="candidates" element={<Placeholder slug="candidates" />} />
        <Route path="discover" element={<Placeholder slug="discover" />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="inbox" element={<Placeholder slug="inbox" />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
  )
}
