import { Ring } from '@/components/Marks'
import { ICONS } from '@/lib/icons'
import type { Shutoff } from '@/lib/kinds'
import { buildShareView } from '@/lib/share/view'
import { JUNIPER_HOUSE } from '@/demo/juniper-house'

const EXAMPLE = '/s/demo'
const view = buildShareView(JUNIPER_HOUSE, { includeAlarm: false })
const water = view.shutoffs[0]!.places[0]!

/** The front page is the thing itself: a shutoff sign, with the real route from the example home on it. */
export default function LandingPage() {
  return (
    <div className="landing">
      <header className="top">
        <div className="bar">
          <p className="wordmark">House Wayfinder</p>
          <a href="/sign-in">Sign in</a>
        </div>
      </header>
      <main>
        <section className="hero water">
          <div className="hero-words">
            <Icon kind="water" />
            <h1>Find the water shutoff in a house you’ve never been in.</h1>
            <p>
              Map a home once and send a link. It leads anyone from the front door to the shutoff, photo by photo, and still works when the signal
              doesn’t.
            </p>
            <a className="button" href={EXAMPLE}>
              Open the example home
            </a>
          </div>
          <ol className="strip" tabIndex={0} aria-label="The way to the water shutoff in the example home">
            {water.steps.map(({ text, photo, mark }, i) => (
              <li key={text}>
                {photo && (
                  <span className="strip-photo">
                    <img src={`${EXAMPLE}/p/${photo.id}/small.jpg`} alt="" width={photo.width} height={photo.height} />
                    <svg viewBox={`0 0 ${photo.width} ${photo.height}`} aria-hidden="true">
                      {mark && <Ring photo={photo} at={mark} />}
                    </svg>
                  </span>
                )}
                <p>
                  <b>{i + 1}</b> {text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className="panels">
          <div>
            <h2>What they see first</h2>
            <p>The three things nobody can find in an emergency, in large type. No account, no app and no typing. Tap one to follow it.</p>
          </div>
          <ul>
            {view.shutoffs.map(({ kind, places: [place] }) => (
              <li key={kind}>
                <a className={`panel ${kind}`} href={`${EXAMPLE}#${kind}`}>
                  <Icon kind={kind} />
                  <span>
                    <b>{place!.label}</b>
                    {place!.where}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section className="pair">
          <div>
            <h2>What you do, once</h2>
            <ol className="guide">
              <li>Walk to each place with your phone’s camera, taking a photo at every door and turn.</li>
              <li>Tap the photos in the order you walked, and say what to do at each one.</li>
              <li>Send a link that ends when the job does. You can turn it off sooner.</li>
            </ol>
            <a className="button" href="/sign-in">
              Map your home
            </a>
          </div>
          <div>
            <h2>What it never keeps</h2>
            <p>
              Alarm codes, door codes and lockbox codes. Text that looks like one is refused, photos lose their location before they are stored, and
              where the alarm is stays off every link unless you add it.
            </p>
          </div>
        </section>
      </main>
      <footer>
        <p>If you smell gas or anyone is in danger, leave and call 911 first.</p>
      </footer>
    </div>
  )
}

function Icon({ kind }: { kind: Shutoff }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path fillRule="evenodd" d={ICONS[kind]} />
    </svg>
  )
}
