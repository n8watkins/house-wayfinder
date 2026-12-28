'use client'

import { useState, type ReactNode } from 'react'
import { Confirm } from '@/components/Confirm'
import { Field, notEmpty, phoneNumber } from '@/components/Field'
import { FRONT_DOOR, HOME_NAME } from '@/lib/guard'
import { TEXT_LIMITS } from '@/lib/limits'
import { DEFAULT_FRONT_TEXT } from '@/lib/model'
import { checkHome, placeStatus } from '@/lib/readiness'
import { photoUses } from '@/lib/routes'
import { AddPhotos } from './AddPhotos'
import { Choice } from './Choice'
import { aboutHome, Go, useEditor } from './context'
import { PhotoTray } from './PhotoTray'
import { Picture } from './Picture'
import { AddPlace, PlaceList } from './PlaceList'

/** The whole job on one page, in the order it is quickest to do. Nothing has to be done in that order. */
export function Overview() {
  const { home, store, waiting, problems } = useEditor()
  const [tray, setTray] = useState<'front' | 'all' | null>(null)
  const uses = photoUses(home)
  const { shutoffsReady } = checkHome(home, waiting)
  const front = home.photos.find(({ id }) => id === home.frontPhotoId)
  const count = home.photos.length
  const todo = home.places.filter((place) => ['empty', 'started'].includes(placeStatus(place, home).state)).length

  return (
    <>
      <h1 id="view-title" tabIndex={-1}>
        {home.name}
      </h1>
      {aboutHome(problems).map((key) => (
        <Choice about={key} what="This" key={key} />
      ))}

      <Stage number={1} title="The map" done={home.floors.length > 0}>
        <p>
          {home.floors.length === 0
            ? 'The first thing people see: the home from above, with a pin for each place. A satellite picture of the outside and a pencil sketch of each floor are enough.'
            : `${home.floors.map((floor) => floor.name).join(', ')}. ${home.places.filter((place) => place.pin).length} of ${home.places.length} places have a pin.`}
        </p>
        <Go to={{ view: 'plan', place: null }} className={home.floors.length === 0 ? 'button primary' : 'button'}>
          {home.floors.length === 0 ? 'Make the map' : 'Open the map'}
        </Go>
      </Stage>

      <Stage number={2} title="Walk the house and take photos" done={count >= 5}>
        {count === 0 ? (
          <WalkGuide />
        ) : (
          <details>
            <summary>How to take the photos</summary>
            <WalkGuide />
          </details>
        )}
        {count > 0 && (
          <p>
            {count === 1 ? '1 photo' : `${count} photos`} so far.{' '}
            <button type="button" className="text" onClick={() => setTray('all')}>
              See or delete them
            </button>
          </p>
        )}
        <AddPhotos label={count === 0 ? 'Choose the photos from your walk' : 'Add photos'} />
      </Stage>

      <Stage number={3} title="Front door" done={front !== undefined}>
        <p>Every route starts here.</p>
        <div className="front-door">
          {front && <Picture photo={front} size="small" alt="The front door" />}
          <button type="button" className={front || count === 0 ? 'button' : 'button primary'} onClick={() => setTray('front')}>
            {front ? 'Use another photo' : 'Choose its photo'}
          </button>
        </div>
        <Field
          label="Which door is it?"
          hint="No codes and no hidden keys: anyone with a link can read this."
          value={home.frontText}
          onChange={(frontText) => store.changeHome({ frontText })}
          about={FRONT_DOOR}
          maxLength={TEXT_LIMITS.frontText}
          example={`${DEFAULT_FRONT_TEXT.replace('.', '')}: the green one under the porch.`}
        />
      </Stage>

      <Stage number={4} title="Places" done={home.places.length > 0 && todo === 0}>
        <p>Do the shutoffs first. Can’t find one? Skip it: links will say it isn’t on this map.</p>
        <PlaceList />
        <AddPlace />
      </Stage>

      <Stage number={5} title="Check and share">
        <p>
          {shutoffsReady && todo > 0
            ? 'The shutoffs are ready. You can make a link now and finish the rest later.'
            : 'Make a link for each person here, and turn it off when the job is done.'}
        </p>
        <Go to={{ view: 'share' }} className="button primary">
          Check and share
        </Go>
      </Stage>

      <section>
        <h2>About this home</h2>
        <Field
          label="Name"
          hint="A nickname, not the address: anyone with a link can see it."
          value={home.name}
          onChange={(name) => store.changeHome({ name })}
          about={HOME_NAME}
          check={notEmpty('It needs a name.')}
          maxLength={TEXT_LIMITS.propertyName}
        />
        <Field
          label="Who should they call if they get stuck?"
          value={home.contactName}
          onChange={(contactName) => store.changeHome({ contactName })}
          maxLength={TEXT_LIMITS.contactName}
        />
        <Field
          label="Their phone number"
          hint="Shown on every link. Leave it empty to show no one."
          inputMode="tel"
          value={home.contactPhone}
          onChange={(contactPhone) => store.changeHome({ contactPhone })}
          about={null}
          check={phoneNumber}
          maxLength={TEXT_LIMITS.contactPhone}
        />
        <Confirm
          label="Delete this home"
          question={`Delete ${home.name}, its photos and its links? The links stop working and nothing can be brought back.`}
          yes="Delete everything"
          no="Keep it"
          onYes={async () => {
            await store.deleteHome()
            window.location.assign('/homes')
          }}
        />
      </section>

      {tray === 'front' && (
        <PhotoTray
          title="Which photo shows the front door?"
          onUse={([frontPhotoId = null]) => store.changeHome({ frontPhotoId })}
          onClose={() => setTray(null)}
        />
      )}
      {tray === 'all' && (
        <PhotoTray
          title="Photos of this home"
          hint="Tap the ones to delete. A photo that is used on the map has to be taken off it first."
          many={{ use: (n) => (n === 0 ? 'Tap photos to delete them' : `Delete ${n === 1 ? '1 photo' : `${n} photos`}`), max: 100 }}
          canAdd={false}
          isOff={(id) => uses.has(id) || waiting.has(id)}
          onUse={async (ids) => {
            for (const id of ids) await store.deletePhoto(id)
          }}
          onClose={() => setTray(null)}
        />
      )}
    </>
  )
}

/** The steps really are in this order, so they are numbered. A finished one gets a tick instead. */
function Stage({ number, title, done, children }: { number: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <section className="stage">
      <h2>
        <span className="number">{done ? <i className="done" role="img" aria-label="Done:" /> : number}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function WalkGuide() {
  return (
    <div className="guide">
      <p>
        Use your phone’s own camera app, not this page. It is faster and needs no signal. Afterwards, open this home on that phone and add all the
        photos in one go.
      </p>
      <ol>
        <li>Take one photo of the front door from outside.</li>
        <li>Walk to the water shutoff. Take a photo at every door, turn and staircase, then one of the shutoff itself.</li>
        <li>Do the same for each other place. Skip any hallway you already have: one photo works in many routes.</li>
        <li>If you like, sketch each floor on paper and take a photo of that too.</li>
      </ol>
      <p className="warning">
        Keep codes out of the photos: no lockbox or door codes, no notes stuck by the alarm, and no people or mail. We can’t check photos for you.
      </p>
    </div>
  )
}
