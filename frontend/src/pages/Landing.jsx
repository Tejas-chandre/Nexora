/**
 * Landing — NEXORA marketing page with the 3D assembly hero.
 * Simplified content: what the platform does, how it works, who it serves.
 */

import { Link } from 'react-router-dom';
import {
  Factory, Wrench, Package, Search, Handshake, Timer, ShieldCheck,
  Boxes, Star, ArrowRight, CircleGauge, RefreshCw,
} from 'lucide-react';
import AssemblyScene from '../three/AssemblyScene.jsx';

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

      {/* ── Problem ────────────────────────────────────────────────────── */}
      <LandSection id="problem" kicker="The problem" title="A ₹200 bearing stops a ₹20-crore line">
        <p className="land-lede">
          When production halts for a missing spare, the search is a phone tree. The part
          often sits on a shelf a few kilometres away — in another factory's store, a
          dealer's rack, a workshop bin — and nobody can see it.
        </p>
        <div className="feature-grid three-col">
          <ProblemCard
            icon={<Boxes size={20} />}
            title="Invisible inventory"
            text="Store rooms are full of usable spares, but no neighbouring unit knows what exists, in what quantity, or in what condition."
          />
          <ProblemCard
            icon={<Package size={20} />}
            title="No common naming"
            text="The same bearing is '6305-2RS', 'SKF 6305', 'the blue seal one'. Phone searches fail on naming long before distance."
          />
          <ProblemCard
            icon={<Timer size={20} />}
            title="Hours lost, lines down"
            text="Every hour of a stopped line costs more than the part. Urgency never reaches the people who actually hold it."
          />
        </div>
      </LandSection>

      {/* ── How it works ───────────────────────────────────────────────── */}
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

      {/* ── Ecosystem ──────────────────────────────────────────────────── */}
      <LandSection id="ecosystem" kicker="Ecosystem" title="Three kinds of organisations, one network">
        <p className="land-lede">
          Every account is both buyer and supplier. The same factory that broadcasts a
          request at noon can fulfil a neighbour's request at two.
        </p>
        <div className="feature-grid three-col">
          <EcoCard
            icon={<Factory size={22} />}
            title="Factory / Manufacturing Unit"
            text="Keeps production spares, sells dead stock, and buys urgently when a line stops."
          />
          <EcoCard
            icon={<Package size={22} />}
            title="Spare-parts Dealer"
            text="Lists shelf stock with photos and freshness badges. Broadcasts bring buyers with a confirmed need."
          />
          <EcoCard
            icon={<Wrench size={22} />}
            title="Repair & Maintenance Workshop"
            text="Offers reconditioned parts and repair services; sources hard-to-find spares from the cluster."
          />
        </div>
        <div className="ecosystem-note">
          <ShieldCheck size={18} />
          <span>
            Administrator access is separate and protected. New organisations are approved
            by an administrator before they can trade.
          </span>
        </div>
      </LandSection>

      {/* ── Trust ──────────────────────────────────────────────────────── */}
      <LandSection id="trust" kicker="Trust" title="Verified organisations, verifiable stock" flipBg>
        <p className="land-lede">
          Every organisation registers with its category and location, verifies its email
          with a one-time code, and is approved by a platform administrator before it can
          list or claim parts.
        </p>
        <div className="feature-grid two-col">
          <MiniFeature icon={<ShieldCheck size={20} />} title="Administered onboarding" text="Registration, email verification and administrator approval — trading unlocks only after all three." />
          <MiniFeature icon={<RefreshCw size={20} />} title="Freshness badges" text="Each listing shows when its owner last verified the stock is really on the shelf — verified recently, verified, or outdated." />
          <MiniFeature icon={<Star size={20} />} title="Ratings at handover" text="Every completed handover closes with a 1–5 star rating, building an organisation-level reliability record." />
          <MiniFeature icon={<Handshake size={20} />} title="Contact privacy" text="Contact details stay hidden until a reservation is made. Discovery never exposes who holds what until both sides commit." />
        </div>
      </LandSection>

      {/* ── Final CTA ──────────────────────────────────────────────────── */}
      <section className="cta-band section">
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

function ProblemCard({ icon, title, text }) {
  return (
    <div className="feature-card">
      <div className="ico bad">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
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

function EcoCard({ icon, title, text }) {
  return (
    <div className="feature-card">
      <div className="ico">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function MiniFeature({ icon, title, text }) {
  return (
    <div className="mini-feature">
      <div className="mini-ico">{icon}</div>
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}

