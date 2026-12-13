import { STAGES } from '../prefs.js'

// The logo's heartbeat line, used as the progress bar: it beats at the current stage.
export default function JourneyTracker({ stage }) {
  return (
    <ol className="journey" aria-label="Your visit progress">
      {STAGES.map((s, i) => (
        <li key={s} className={i < stage ? 'done' : i === stage ? 'now' : ''} aria-current={i === stage ? 'step' : undefined}>
          <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
            <path d={i === stage ? 'M0 16H32L39 6L47 29L55 2L62 16H100' : 'M0 16H100'} vectorEffect="non-scaling-stroke" />
          </svg>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  )
}
