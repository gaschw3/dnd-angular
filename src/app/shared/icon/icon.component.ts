import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';

// Renders Font Awesome icon definitions as inline SVG without the FA runtime (~110 kB off the initial bundle).
// Keeps the fa-icon selector and FA 7's base styles so existing templates and scss stay as they were.
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- stands in for angular-fontawesome's fa-icon
  selector: 'fa-icon',
  template: `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      class="svg-inline--fa"
      [class.fa-spin]="animation() === 'spin'"
      [attr.viewBox]="viewBox()"
      [attr.data-icon]="icon().iconName"
      aria-hidden="true"
      focusable="false"
      role="img"
    >
      @for (path of paths(); track $index) {
        <path fill="currentColor" [attr.d]="path" />
      }
    </svg>
  `,
  styles: `
    .svg-inline--fa {
      box-sizing: content-box;
      display: var(--fa-display, inline-block);
      height: 1em;
      overflow: visible;
      vertical-align: -0.125em;
      width: var(--fa-width, 1.25em);
    }

    .fa-spin {
      animation: fa-spin var(--fa-animation-duration, 2s) linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
      .fa-spin {
        animation: none;
      }
    }

    @keyframes fa-spin {
      from {
        transform: rotate(0deg);
      }
      to {
        transform: rotate(360deg);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class IconComponent {
  readonly icon = input.required<IconDefinition>();
  readonly animation = input<'spin'>();

  readonly viewBox = computed(() => {
    const [width, height] = this.icon().icon;
    return `0 0 ${width} ${height}`;
  });

  readonly paths = computed(() => {
    const data = this.icon().icon[4];
    return Array.isArray(data) ? data : [data];
  });
}
