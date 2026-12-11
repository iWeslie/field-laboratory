// te's tech-spec band for one effect: the big "cwo specifications" title, the highlights as • bullets, the four
// encoders as te's size-guide table, then keys, mouse and the guide link.
import type { ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { ENCODER_LABEL, ENCODERS } from '../../core/types'
import type { FxDef } from '../../fx/types'
import type { FxTarget } from '../../audio/fxapi'
import { SpecCell, SpecList, SpecRows } from './store'

const CAP: Record<string, string> = {
  blue: 'var(--cap-blue)',
  green: 'var(--cap-ochre)',
  white: 'var(--cap-gray)',
  orange: 'var(--cap-orange)',
}

/** a tiny encoder cap, side view: knurled shaft + coloured cap (our own pictogram) */
export function CapGlyph({ color }: { color: string }): ReactElement {
  return (
    <svg className="fxe-cap" viewBox="0 0 12 16" aria-hidden>
      <rect x="2.5" y="9.5" width="7" height="6" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M4.5 10 V15 M6 10 V15 M7.5 10 V15" stroke="currentColor" strokeWidth="0.6" />
      <rect x="1" y="1" width="10" height="8.5" rx="1.2" fill={CAP[color]} />
    </svg>
  )
}

export function SpecBlock({
  def,
  target,
  bpm,
  midi,
}: {
  def: FxDef
  target: FxTarget
  bpm: number
  midi: string
}): ReactElement {
  const ccBase = target === 'master' ? 70 : 54
  const desc = def.description?.trim()
  return (
    <SpecRows className="fxe-specs">
      <SpecCell title={<>{def.name} specifications</>} />
      <SpecCell>
        <SpecList
          lead={`${def.name} highlights`}
          items={[
            `family: ${def.family}`,
            'on the field: T3 in synth or drum mode. shift + T3 opens the effect browser, T3 toggles it.',
            'master fx: mixer → T3. after the eq, not recorded to tape, but in the mixdown.',
            `here: real-time web audio${def.worklets?.length ? ' (audio worklet)' : ''}, smoothed per sample.`,
          ]}
        />
      </SpecCell>
      <SpecCell wide>
        <table className="fxe-table">
          <thead>
            <tr>
              <th scope="col">encoder</th>
              <th scope="col">param</th>
              <th scope="col">min</th>
              <th scope="col">default</th>
              <th scope="col">max</th>
              <th scope="col">cc</th>
            </tr>
          </thead>
          <tbody>
            {ENCODERS.map((e, i) => {
              const p = def.params[i]
              return (
                <tr key={e}>
                  <th scope="row">
                    <span className="fxe-enc-name">
                      <CapGlyph color={e} />
                      {ENCODER_LABEL[e]}
                    </span>
                  </th>
                  <td className="fxe-param">{p.label}</td>
                  <td className="tnum">{p.format(0, bpm)}</td>
                  <td className="tnum is-sel">{p.format(p.default, bpm)}</td>
                  <td className="tnum">{p.format(1, bpm)}</td>
                  <td className="tnum">{ccBase + i}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </SpecCell>

      <SpecCell />
      <SpecCell>
        <p className="fxe-desc">{desc || `${def.name}. four encoders, one effect.`}</p>
      </SpecCell>
      <SpecCell>
        <div className="fxe-keysec">
          <SpecList
            lead="keys"
            items={[
              'q w e r: turn up',
              'a s d f: turn down',
              'shift: fine steps',
              'space: play / stop',
              'b: a/b',
              '← →: previous / next effect',
            ]}
          />
        </div>
        <SpecList
          lead="mouse"
          items={['drag an encoder up or down', 'scroll on it', 'double-click it for the middle']}
        />
      </SpecCell>
      <SpecCell>
        <p>
          for more on the field’s effects <Link to="/guide">visit the guide</Link>
        </p>
        <p className="fxe-midi">{midi}</p>
      </SpecCell>
    </SpecRows>
  )
}
