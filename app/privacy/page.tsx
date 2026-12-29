import css from '../../src/game/panel.module.css'

export const metadata = { title: 'Privacy | People of CMRTC' }

export default function Privacy() {
  return (
    <main className={css.page}>
      <div style={{ maxWidth: 680, margin: '0 auto' }}>
        <h1>Privacy</h1>
        <p style={{ margin: '0 0 14px' }}>
          People of CMRTC is a student game made by the CodeOHolics Community. It is not an official service
          of the college.
        </p>
        <h2>What we save</h2>
        <ul style={{ margin: '0 0 14px', paddingLeft: 20, listStyle: 'disc' }}>
          <li>Your email address and, if you sign in with Google or connect LinkedIn, the name and picture address on that account.</li>
          <li>When you sign in, and the network address and browser you use, as part of keeping sign-in secure.</li>
          <li>Your name in the game and any earlier ones, your character, level, points, tokens, energy and activity.</li>
          <li>The parts of the campus map you have opened, the secrets you found, and the last spot you stood at, so you can carry on from there.</li>
          <li>What you add yourself: your profile and any LinkedIn, Instagram, GitHub, X or website you add to it, wall graffiti, posts, event sign-ups, follows, blocks and reports.</li>
        </ul>
        <p style={{ margin: '0 0 14px' }}>
          Where you walk and what you say in the live campus is passed to the players who are online. We do not save what you say, or your route.
          If you turn your mic on, Cloudflare carries your voice to the players who can hear you, and we never record it.
        </p>
        <h2>Who can see it</h2>
        <ul style={{ margin: '0 0 14px', paddingLeft: 20, listStyle: 'disc' }}>
          <li>Other players see your name, character, profile, progress, when you last visited, and what you add in public.</li>
          <li>Your socials and website are part of your profile. You can choose to show them to friends only.</li>
          <li>The people running an event you sign up for see your name on its list.</li>
          <li>Only the game’s admins see your email address and your Google or LinkedIn name.</li>
        </ul>
        <p style={{ margin: '0 0 14px' }}>
          We use what we get from Google and LinkedIn only to sign you in and check your name. We do not sell your data, show ads, or use
          it for anything else. The game runs on Supabase, Cloudflare and Vercel, which store or pass on the data for us.
        </p>
        <h2>Removing your data</h2>
        <p style={{ margin: '0 0 14px' }}>
          Players cannot delete an account themselves. Ask an admin, or write to the contact address shown when you select
          the game’s name on Google’s sign-in screen, and an admin will erase it. If you were banned, we keep a coded
          fingerprint of your email address so the ban still works.
        </p>
        <p style={{ margin: '0 0 14px' }}>
          <a href="/play" style={{ color: '#e8b34a' }}>
            Back to the game
          </a>
        </p>
      </div>
    </main>
  )
}
