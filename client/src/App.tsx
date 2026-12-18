import { pages } from "@shared/pages";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import LandingPage from "./pages/LandingPage";
import Login from "./pages/Login";
import Services from "./pages/Services";
import MeetYessie from "./pages/MeetYessie";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import PayPage from "./pages/PayPage";
import EducationPage from "./pages/EducationPage";
import { StudioContact, StudioAccount } from "./pages/Studio";

function Router() {
  return (
    <Switch>
      <Route path={pages.home} component={LandingPage} />
      <Route path={pages.login} component={Login} />
      <Route path={pages.book} component={StudioContact} />
      <Route path={pages.shop} component={StudioContact} />
      <Route path={pages.packages} component={Services} />
      <Route path={pages.services} component={Services} />
      <Route path={pages.meet} component={MeetYessie} />
      <Route path={pages.about} component={MeetYessie} />
      <Route path={pages.intake} component={StudioContact} />
      <Route path={pages.review} component={StudioContact} />
      <Route path={pages.privacy} component={Privacy} />
      <Route path={pages.terms} component={Terms} />
      <Route path={pages.contact} component={StudioContact} />
      <Route path={pages.pay} component={PayPage} />
      <Route path={pages.blog} component={EducationPage} />
      <Route path={pages.education} component={EducationPage} />
      <Route path={pages.article} component={EducationPage} />
      <Route path={pages.account} component={StudioAccount} />
      <Route path={pages.overview} component={StudioAccount} />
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
