import BuildTest from './app/BuildTest'
import EditTest from './app/EditTest'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import Home from './pages/Home'
import Start from './pages/Start'
import ForRecruiters from './pages/ForRecruiters'
import ForJobSeekers from './pages/ForJobSeekers'
import JobBoard from './pages/JobBoard'
import JobPage from './pages/JobPage'
import PostJob from './app/PostJob'
import { JobDetailPage, JobsPage } from './app/Jobs'
import ForPartners from './pages/ForPartners'
import PartnerConnect from './pages/PartnerConnect'
import PartnerLayout from './partner/PartnerLayout'
import PartnerOverview from './partner/PartnerOverview'
import PartnerIntegration from './partner/PartnerIntegration'
import PartnerInbox from './partner/PartnerInbox'
import PartnerDetails from './partner/PartnerDetails'
import { PartnerDetailPage, PartnersPage } from './admin/PartnersPage'
import Welcome from './pages/Welcome'
import Login from './pages/Login'
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import AppLayout from './app/AppLayout'
import AppHome from './app/Home'
import InboxPage from './app/InboxPage'
import Candidates from './app/Candidates'
import Discover from './app/Discover'
import SharesPage from './admin/SharesPage'
import AdminJobsPage from './admin/JobsPage'
import RoleRequestsPage from './admin/RoleRequestsPage'
import SimulationsPage from './admin/SimulationsPage'
import ReferPage from './app/ReferPage'
import GuestsPage from './admin/GuestsPage'
import SwitchRole from './app/SwitchRole'
import ProfilePage from './app/ProfilePage'
import BillingPage from './app/BillingPage'
import { MyTestsPage, NewTestPage, PractisePage, ProgressPage, TestResultsPage } from './app/Tests'
import { TestRunner } from './app/Take'
import ShareLanding from './pages/ShareLanding'
import TestLanding from './pages/TestLanding'
import TakeShell from './pages/TakeShell'
import AdminLayout from './admin/AdminLayout'
import AdminLogin from './admin/AdminLogin'
import SetPassword from './admin/SetPassword'
import Overview from './admin/Overview'
import UsersPage from './admin/UsersPage'
import UserDetail from './admin/UserDetail'
import ImportPage from './admin/ImportPage'
import MessagesPage from './admin/MessagesPage'
import { QuestionsPage, TemplatesPage, TestsPage } from './admin/QuestionsPage'

/** Old links pointed inside the app. Test links are public now. */
function OldTestLink() {
  const { slug = '' } = useParams()
  return <Navigate to={`/t/${slug}`} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/start" element={<Start />} />
      <Route path="/for-recruiters" element={<ForRecruiters />} />
      <Route path="/for-job-seekers" element={<ForJobSeekers />} />
      <Route path="/jobs" element={<JobBoard />} />
      <Route path="/j/:slug" element={<JobPage />} />
      <Route path="/partners" element={<ForPartners />} />
      <Route path="/connect/:slug" element={<PartnerConnect />} />
      <Route path="/partner" element={<PartnerLayout />}>
        <Route index element={<PartnerOverview />} />
        <Route path="integration" element={<PartnerIntegration />} />
        <Route path="inbox" element={<PartnerInbox />} />
        <Route path="details" element={<PartnerDetails />} />
        <Route path="*" element={<Navigate to="/partner" replace />} />
      </Route>
      <Route path="/login" element={<Login />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/t/:slug" element={<TestLanding />} />
      <Route path="/c/:code" element={<ShareLanding kind="c" />} />
      <Route path="/r/:code" element={<ShareLanding kind="r" />} />
      <Route path="/take/:id" element={<TakeShell />} />

      <Route path="/app/switch/:role" element={<SwitchRole />} />
      <Route path="/app" element={<AppLayout />}>
        <Route index element={<AppHome />} />
        <Route path="practise" element={<PractisePage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="jobs/new" element={<PostJob />} />
        <Route path="jobs/:id" element={<JobDetailPage />} />
        <Route path="tests" element={<MyTestsPage />} />
        <Route path="tests/new" element={<BuildTest />} />
        <Route path="tests/pick" element={<NewTestPage />} />
        <Route path="tests/:id/edit" element={<EditTest />} />
        <Route path="tests/:id" element={<TestResultsPage />} />
        <Route path="t/:slug" element={<OldTestLink />} />
        <Route path="take/:id" element={<TestRunner />} />
        <Route path="progress" element={<ProgressPage />} />
        <Route path="candidates" element={<Candidates />} />
        <Route path="discover" element={<Discover />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="refer" element={<ReferPage />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Route>

      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin/set-password" element={<SetPassword />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Overview />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="guests" element={<GuestsPage />} />
        <Route path="shares" element={<SharesPage />} />
        <Route path="jobs" element={<AdminJobsPage />} />
        <Route path="requests" element={<RoleRequestsPage />} />
        <Route path="simulations" element={<SimulationsPage />} />
        <Route path="users/:id" element={<UserDetail />} />
        <Route path="questions" element={<QuestionsPage />} />
        <Route path="templates" element={<TemplatesPage />} />
        <Route path="tests" element={<TestsPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="partners" element={<PartnersPage />} />
        <Route path="partners/:id" element={<PartnerDetailPage />} />
        <Route path="import" element={<ImportPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
  )
}
