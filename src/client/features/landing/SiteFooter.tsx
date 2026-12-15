import { DashboardBrand } from "../weddings/DashboardBrand.js";

export function SiteFooter() {
  return <footer className="landing-footer landing-white">
    <div className="landing-container">
      <a href="#" className="dashboard-brand" aria-label="Make My Marriage home"><DashboardBrand /></a>
      <p>Private wedding planning for couples &amp; families.</p>
    </div>
  </footer>;
}
