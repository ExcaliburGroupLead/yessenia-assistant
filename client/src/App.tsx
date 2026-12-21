import { dashboardOnly, setupOnly } from "@/dashboardMode";
import { pages } from "@shared/pages";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Inbox from "./pages/Inbox";
import Overview from "./pages/Overview";
import Insights from "./pages/Insights";
import Forms from "./pages/Forms";
import Conversation from "./pages/Conversation";
import Clients from "./pages/Clients";
import ClientDetail from "./pages/ClientDetail";
import Calendar from "./pages/Calendar";
import Analytics from "./pages/Analytics";
import Settings from "./pages/Settings";
import LandingPage from "./pages/LandingPage";
import Login from "./pages/Login";
import Account from "./pages/Account";
import Shop from "./pages/Shop";
import ShopAdmin from "./pages/ShopAdmin";
import WaitlistAdmin from "./pages/WaitlistAdmin";
import BookingPage from "./pages/BookingPage";
import Packages from "./pages/Packages";
import MeetYessie from "./pages/MeetYessie";
import Services from "./pages/Services";
import IntakePage from "./pages/IntakePage";
import ReviewPage from "./pages/ReviewPage";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import ContactPage from "./pages/ContactPage";
import Reviews from "./pages/Reviews";
import PayPage from "./pages/PayPage";
import Blog from "./pages/Blog";
import EducationPage from "./pages/EducationPage";
import BlogPostPage from "./pages/BlogPostPage";
import BlogAdmin from "./pages/BlogAdmin";
import Referrals from "./pages/Referrals";
import Expenses from "./pages/Expenses";
import Invoices from "./pages/Invoices";
import Marketing from "./pages/Marketing";

import {StudioAccount, StudioContact} from "./pages/Studio";
import StudioLogin from "./pages/StudioLogin";

function Router() {
  return (
    <Switch>
      {/* Public routes — no auth required */}
      <Route path={pages.home} component={LandingPage} />
      <Route path={pages.login} component={dashboardOnly ? StudioLogin : Login} />
      <Route path={pages.book} component={dashboardOnly ? StudioContact : BookingPage} />
      <Route path={pages.shop} component={dashboardOnly ? StudioContact : Shop} />
      <Route path={pages.packages} component={dashboardOnly ? Services : Packages} />
      <Route path={pages.services} component={Services} />
      <Route path={pages.meet} component={MeetYessie} />
      <Route path={pages.about} component={MeetYessie} />
      <Route path={pages.intake} component={dashboardOnly ? StudioContact : IntakePage} />
      <Route path={pages.review} component={dashboardOnly ? StudioContact : ReviewPage} />
      <Route path={pages.privacy} component={Privacy} />
      <Route path={pages.terms} component={Terms} />
      <Route path={pages.contact} component={dashboardOnly ? StudioContact : ContactPage} />
      <Route path={pages.pay} component={PayPage} />
      <Route path={pages.blog} component={dashboardOnly ? EducationPage : Blog} />
      <Route path={pages.education} component={EducationPage} />
      <Route path={pages.article} component={dashboardOnly ? EducationPage : BlogPostPage} />

      {/* Customer routes — any signed-in user */}
      <Route path={pages.account} component={dashboardOnly ? StudioAccount : Account} />

      {setupOnly && <Route path={pages.calendar} component={StudioAccount} />}
      {setupOnly && <Route path={pages.settings} component={Settings} />}
      {setupOnly && <Route component={NotFound} />}

      {/* Dashboard routes — auth handled inside DashboardLayout */}
      <Route path={pages.overview} component={Overview} />
      <Route path={pages.insights} component={Insights} />
      <Route path={pages.forms} component={Forms} />
      <Route path={pages.inbox} component={Inbox} />
      <Route path={pages.conversation} component={Conversation} />
      <Route path={pages.clients} component={Clients} />
      <Route path={pages.client} component={ClientDetail} />
      <Route path={pages.calendar} component={Calendar} />
      <Route path={pages.waitlist} component={WaitlistAdmin} />
      <Route path={pages.reviews} component={Reviews} />
      <Route path={pages.referrals} component={Referrals} />
      <Route path={pages.expenses} component={Expenses} />
      <Route path={pages.invoices} component={Invoices} />
      <Route path={pages.products} component={ShopAdmin} />
      <Route path={pages.marketing} component={Marketing} />
      <Route path={pages.blogAdmin} component={BlogAdmin} />
      <Route path={pages.analytics} component={Analytics} />
      <Route path={pages.settings} component={Settings} />

      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster richColors position="top-right" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
