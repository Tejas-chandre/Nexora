/**
 * Landing — NEXORA marketing page with the 3D assembly hero.
 * Simplified structure: Hero, Intro, How It Works, Key Features (Ecosystem), Get Started, Footer
 */

import { Link } from 'react-router-dom';
import {
  Factory, Wrench, Package, Search, Handshake, Timer, ShieldCheck,
  Boxes, Star, ArrowRight, CircleGauge, RefreshCw, Sparkles,
} from 'lucide-react';
import AssemblyScene from '../three/AssemblyScene.jsx';
import Footer from '../layouts/Footer.jsx';

export default function Landing() {
  return (
    <div className="landing">
      {/* ── Hero: 3D + headline + primary CTA ──────────────────────────── */}
      <section className="hero">
        <AssemblyScene />
        <div className="hero-copy">
          <p className="hero-kicker">NEXORA — spare-part network for industrial clusters</p>
          <h1>
            The part is nearby.
            <br />
            Now it's findable.
          </h1>
          <p className="lede">
            NEXORA connects factories, dealers and repair workshops in one industrial
            cluster — so idle inventory on one shelf becomes the fix for a stopped line
            across town.
          </p>
          <div className="hero-cta">
            <Link to="/register" className="btn large">
              Register your organisation <ArrowRight size={18} />
            </Link>
            <a href="#how-it-works" className="btn large ghost">
              See how it works
            </a>
          </div>
          <div className="hero-facts">
            <div>
              <b>45 min</b>
              <span>target: request to part-in-hand</span>
            </div>
            <div>
              <b>2 hrs</b>
              <span>reservation lock on a claimed part</span>
            </div>
            <div>
              <b>50 km</b>
              <span>broadcast radius for urgent needs</span>
            </div>
          </div>
        </div>
        <div className="scroll-hint" aria-hidden="true">
          <CircleGauge size={18} />
        </div>
      </section>

      {/* ── Intro: what NEXORA does in 2–3 lines ─────────────────────────── */}
      <section className="intro section" id="intro">
        <div className="container">
          <div className="intro-content">
            <h2>Industrial spares, visible and verifiable</h2>
            <p>
              NEXORA is a hyper-local network where every organisation acts as both buyer
              and supplier. List your stock with photos and freshness badges. Search by
              part number, brand or condition — scored by distance and recency. When
              nothing matches, broadcast an urgent need to the whole cluster.
            </p>
            <p>
              Every handover is confirmed with a code and closed with a rating, building
              a reliability record that compounds trust across the network.
            </p>
          </div>
        </div>
      </section>

      {/* ── How It Works ───────────────────────────────────────────────── */}
      <LandSection id="how-it-works" kicker="How it works" title="From listing to handover in four steps" flipBg>
        <div className="how-grid">
          <HowStep
            n="1"
            icon={<Package size={20} />}
            title="List your spares"
            text="Photo, name, part number, brand, quantity or 'qty unknown — call me', condition. Two minutes per part."
          />
          <HowStep
            n="2"
            icon={<Search size={20} />}
            title="Search or broadcast"
            text="Scored search first — part number, brand, freshness and distance. If nothing matches, broadcast the need to every organisation in your radius."
          />
          <HowStep
            n="3"
            icon={<Handshake size={20} />}
            title="Reserve with a lock"
            text="A holder claims the request with one of their parts. A code locks it for 2 hours and reveals contact details to both sides."
          />
          <HowStep
            n="4"
            icon={<Star size={20} />}
            title="Hand over and rate"
            text="Pickup is confirmed with the code, then closed with a 1–5 star rating — building a reliability record for every organisation."
          />
        </div>
      </LandSection>

      {/* ── Key Features / Ecosystem ───────────────────────────────────── */}
      <LandSection id="features" kicker="Key features" title="Three organisation types, one network, verifiable trust">
        <p className="land-lede">
          Every account is both buyer and supplier. The same factory that broadcasts a
          request at noon can fulfil a neighbour's request at two.
        </p>
        <div className="feature-grid three-col">
          <FeatureCard
            icon={<Factory size={22} />}
            title="Factory / Manufacturing Unit"
            text="Keeps production spares, sells dead stock, and buys urgently when a line stops."
            accent="factory"
          />
          <FeatureCard
            icon={<Package size={22} />}
            title="Spare-parts Dealer"
            text="Lists shelf stock with photos and freshness badges. Broadcasts bring buyers with a confirmed need."
            accent="dealer"
          />
          <FeatureCard
            icon={<Wrench size={22} />}
            title="Repair &amp; Maintenance Workshop"
            text="Offers reconditioned parts and repair services; sources hard-to-find spares from the cluster."
            accent="repair"
          />
        </div>

        <div className="trust-badges">
          <TrustBadge icon={<ShieldCheck size={20} />} title="Administered onboarding" text="Registration, email verification and administrator approval — trading unlocks only after all three." />
          <TrustBadge icon={<RefreshCw size={20} />} title="Freshness badges" text="Each listing shows when its owner last verified the stock is really on the shelf — verified recently, verified, or outdated." />
          <TrustBadge icon={<Star size={20} />} title="Ratings at handover" text="Every completed handover closes with a 1–5 star rating, building an organisation-level reliability record." />
          <TrustBadge icon={<Handshake size={20} />} title="Contact privacy" text="Public listings show seller organisation and location; direct contact details stay private until a reservation is approved." />
        </div>
      </LandSection>

      {/* ── Get Started CTA ────────────────────────────────────────────── */}
      <section className="cta-band section" id="get-started">
        <div className="container">
          <h2>Put the cluster's shelves to work.</h2>
          <p>
            Register your organisation, list what you hold, and be the reason a
            neighbouring line restarts today.
          </p>
          <div className="row center-wrap">
            <Link to="/register" className="btn large">
              Register your organisation <ArrowRight size={18} />
            </Link>
            <Link to="/login" className="btn large ghost">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <Footer />
    </div>
  );
}

/* ── Section scaffolding ──────────────────────────────────────────────── */

function LandSection({ id, kicker, title, children, flipBg }) {
  return (
    <section id={id} className={`land-section section${flipBg ? ' alt' : ''}`}>
      <div className="container">
        <div className="land-head">
          <span className="kicker">{kicker}</span>
          <h2>{title}</h2>
        </div>
        {children}
      </div>
    </section>
  );
}

function HowStep({ n, icon, title, text }) {
  return (
    <div className="how-step">
      <div className="how-step-head">
        <span className="how-num">{n}</span>
        <span className="how-ico">{icon}</span>
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function FeatureCard({ icon, title, text, accent }) {
  return (
    <div className={`feature-card accent-${accent}`}>
      <div className="ico">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function TrustBadge({ icon, title, text }) {
  return (
    <div className="trust-badge">
      <div className="mini-ico">{icon}</div>
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}