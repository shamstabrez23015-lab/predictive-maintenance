import { Link } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";

function NotFoundPage() {
  return (
    <div className="page-container not-found-page">
      <div className="not-found-card">
        <Compass size={44} className="not-found-icon" />
        <h1>404</h1>
        <h2>Page Not Found</h2>
        <p>
          The route you requested does not exist in Predict-X. Check the URL or
          return to the main monitoring dashboard.
        </p>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={16} />
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}

export default NotFoundPage;
