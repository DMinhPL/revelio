/**
 * App background: a cool aurora of slowly drifting colour fields that the glass
 * panels blur and refract. Also defines the SVG filter used for liquid refraction
 * (`backdrop-filter: url(#liquid-glass)`, applied only on Chromium — see LiquidFlag).
 */
import { LiquidFlag } from './liquid-flag';

export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden>
      <LiquidFlag />
      <span className="backdrop__blob backdrop__blob--cyan" />
      <span className="backdrop__blob backdrop__blob--indigo" />
      <span className="backdrop__blob backdrop__blob--violet" />
      <span className="backdrop__blob backdrop__blob--teal" />
      <span className="backdrop__blob backdrop__blob--sky" />
      <svg className="backdrop__filters" width="0" height="0">
        <filter
          id="liquid-glass"
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.006 0.011"
            numOctaves="2"
            seed="11"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="2.5" result="ripple" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="ripple"
            scale="42"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>
    </div>
  );
}
