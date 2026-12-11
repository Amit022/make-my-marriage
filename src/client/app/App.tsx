export function App() {
  return (
    <main className="page-shell">
      <section className="welcome-card" aria-labelledby="page-title">
        <p className="eyebrow">Make My Marriage</p>
        <h1 id="page-title">A thoughtful start to your plans.</h1>
        <p className="welcome-copy">
          Your shared wedding workspace is ready to take shape. Planning tools
          and guest pages will live here.
        </p>
        <div className="status-pill" role="status">
          <span className="status-dot" aria-hidden="true" />
          Scaffold ready
        </div>
      </section>
    </main>
  );
}
