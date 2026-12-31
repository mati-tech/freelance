import Link from "next/link";

const highlights = [
  { number: "01", title: "Build your profile", description: "Showcase your skills, experience, and the work you are proud of." },
  { number: "02", title: "Find the right match", description: "Explore opportunities or discover professionals who fit the brief." },
  { number: "03", title: "Work with clarity", description: "Agree on the scope and terms before a contract begins." },
];

export default function HomePage() {
  return (
    <main>
      <header className="site-header">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <nav aria-label="Main navigation">
          <Link href="/jobs/">Find work</Link>
          <Link href="/professionals/">Find talent</Link>
          <Link href="/post-job/">Post a job</Link>
        </nav>
        <div className="header-auth">
          <Link className="header-link" href="/sign-in/">Sign in</Link>
          <Link className="header-link" href="/sign-up/">Join free <span aria-hidden="true">↗</span></Link>
        </div>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> A better way to work together</p>
          <h1>Good work starts with <em>the right people.</em></h1>
          <p className="hero-description">A thoughtful marketplace for independent professionals and the people who need their expertise. Find your next opportunity or the talent to make it happen.</p>
          <div className="hero-actions">
            <Link className="button button-primary" href="/sign-up/">Join for free <span aria-hidden="true">→</span></Link>
            <Link className="button button-secondary" href="/sign-in/">Sign in</Link>
          </div>
          <p className="hero-note">Free to join. Clear terms. Better collaborations.</p>
        </div>
        <div className="hero-art" aria-label="Abstract illustration of connected people and ideas" role="img">
          <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
          <div className="art-core"><span>f.</span></div>
          <div className="art-card art-card-top"><span className="art-avatar avatar-one">A</span><span><b>Alex Morgan</b><small>Product designer</small></span><i>✳</i></div>
          <div className="art-card art-card-bottom"><span className="art-avatar avatar-two">J</span><span><b>Jordan Lee</b><small>Independent developer</small></span><i>↗</i></div>
          <span className="art-spark spark-one">✳</span><span className="art-spark spark-two">✦</span>
        </div>
      </section>
      <section className="intro-strip">
        <p>Made for people who take their work seriously — and themselves lightly.</p>
        <span>INDEPENDENT BY NATURE · BETTER TOGETHER</span>
      </section>
      <section className="steps-section">
        <div className="section-heading"><p className="eyebrow">A simple way forward</p><h2>Make room for <em>great work.</em></h2></div>
        <div className="steps-grid">
          {highlights.map((item) => <article className="step-card" key={item.number}><span className="step-number">{item.number}</span><h3>{item.title}</h3><p>{item.description}</p></article>)}
        </div>
      </section>
      <footer className="site-footer">
        <Link className="wordmark" href="/">freelance<span>.</span></Link>
        <p>Built around good work and fair collaboration.</p>
        <span>© {new Date().getFullYear()} Freelance</span>
      </footer>
    </main>
  );
}
