import { Component, computed, forwardRef, input, signal } from '@angular/core';

import { LoreBlock, LoreWidget } from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';

interface HeptagramNode {
  index: number;
  name: string;
  colorKey: string;
  metaA?: string;
  metaB?: string;
  body: LoreBlock[];
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
}

interface HeptagramEdge {
  from: number;
  to: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'ally' | 'enemy';
}

const CX = 200;
const CY = 200;
const RADIUS = 132;
const LABEL_RADIUS = 166;
let nextHaloId = 0;

// :::heptagram{title="…" metaA="Metal" metaB="Gem"}
//   7 "== Name | colorKey | MetaA | MetaB" sections placed around the cycle;
//   an optional 8th section populates the central intersection node.
@Component({
  selector: 'app-lore-heptagram',
  imports: [RichTextPipe, forwardRef(() => LoreBlocksComponent)],
  template: `
    <section class="lore-heptagram" [attr.aria-label]="title()">
      <div class="lore-heptagram-stage">
        <svg class="lore-heptagram-svg" viewBox="0 0 400 400" role="img" [attr.aria-label]="title()">
          <defs>
            <radialGradient [attr.id]="haloId" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="var(--theme-primary)" stop-opacity="0.16" />
              <stop offset="72%" stop-color="var(--theme-primary)" stop-opacity="0.03" />
              <stop offset="100%" stop-color="var(--theme-primary)" stop-opacity="0" />
            </radialGradient>
          </defs>

          <!-- Outer arcane guide rings -->
          <circle class="lore-heptagram-halo" [attr.fill]="'url(#' + haloId + ')'" [attr.cx]="cx" [attr.cy]="cy" r="154" />
          <circle class="lore-heptagram-ring" [attr.cx]="cx" [attr.cy]="cy" [attr.r]="radius" />
          <circle class="lore-heptagram-ring is-inner" [attr.cx]="cx" [attr.cy]="cy" r="56" />

          <!-- Star chords (enemy links: +/-3) -->
          @for (edge of enemyEdges(); track $index) {
            <line
              class="lore-heptagram-edge is-enemy"
              [class.is-highlighted]="isEdgeHighlighted(edge)"
              [class.is-dimmed]="isEdgeDimmed(edge)"
              [attr.x1]="edge.x1"
              [attr.y1]="edge.y1"
              [attr.x2]="edge.x2"
              [attr.y2]="edge.y2"
            />
          }

          <!-- Perimeter chords (allied links: +/-1) -->
          @for (edge of allyEdges(); track $index) {
            <line
              class="lore-heptagram-edge is-ally"
              [class.is-highlighted]="isEdgeHighlighted(edge)"
              [class.is-dimmed]="isEdgeDimmed(edge)"
              [attr.x1]="edge.x1"
              [attr.y1]="edge.y1"
              [attr.x2]="edge.x2"
              [attr.y2]="edge.y2"
            />
          }

          <!-- Spokes to center when center node is active -->
          @if (centerNode(); as center) {
            @for (node of ringNodes(); track node.index) {
              <line
                class="lore-heptagram-spoke"
                [class.is-highlighted]="selected() === 'center'"
                [attr.x1]="cx"
                [attr.y1]="cy"
                [attr.x2]="node.x"
                [attr.y2]="node.y"
              />
            }
          }

          <!-- Center intersection node (optional 8th section) -->
          @if (centerNode(); as center) {
            <g
              [class]="'lore-heptagram-node is-center tone-' + center.colorKey"
              [class.is-selected]="selected() === 'center'"
              role="button"
              tabindex="0"
              [attr.aria-pressed]="selected() === 'center'"
              [attr.aria-label]="plainLabel(center.name)"
              (click)="select('center')"
              (keydown.enter)="select('center')"
              (keydown.space)="onNodeSpace($event, 'center')"
            >
              <circle class="lore-heptagram-node-glow" [attr.cx]="cx" [attr.cy]="cy" r="27" />
              <circle class="lore-heptagram-node-dot" [attr.cx]="cx" [attr.cy]="cy" r="19" />
            </g>
          }

          <!-- Outer 7 nodes -->
          @for (node of ringNodes(); track node.index) {
            @let rel = relationOf(node.index);
            <g
              [class]="'lore-heptagram-node tone-' + node.colorKey"
              [class.is-selected]="rel === 'selected'"
              [class.is-ally]="rel === 'ally'"
              [class.is-enemy]="rel === 'enemy'"
              [class.is-neutral]="rel === 'neutral'"
              role="button"
              tabindex="0"
              [attr.aria-pressed]="rel === 'selected'"
              [attr.aria-label]="plainLabel(node.name)"
              (click)="select(node.index)"
              (keydown.enter)="select(node.index)"
              (keydown.space)="onNodeSpace($event, node.index)"
            >
              <circle class="lore-heptagram-node-glow" [attr.cx]="node.x" [attr.cy]="node.y" r="22" />
              <circle class="lore-heptagram-node-dot" [attr.cx]="node.x" [attr.cy]="node.y" r="14" />
              <text
                class="lore-heptagram-label"
                [attr.x]="node.labelX"
                [attr.y]="node.labelY"
                [attr.text-anchor]="node.anchor"
              >{{ plainLabel(node.name) }}</text>
            </g>
          }
        </svg>

        <div class="lore-heptagram-legend" aria-hidden="true">
          <span class="lore-heptagram-key is-ally">Allied</span>
          <span class="lore-heptagram-key is-enemy">Enemy</span>
          @if (centerNode()) {
            <span class="lore-heptagram-key is-center">Center: Beyond the Seven</span>
          }
        </div>
      </div>

      @if (activeNode(); as node) {
        <div [class]="'lore-heptagram-panel tone-' + node.colorKey">
          <header class="lore-heptagram-head">
            <span class="lore-heptagram-swatch" aria-hidden="true"></span>
            <h4 class="lore-heptagram-name" [innerHtml]="node.name | richText"></h4>
          </header>

          @if (node.metaA || node.metaB) {
            <dl class="lore-heptagram-meta">
              @if (node.metaA) {
                <div class="lore-heptagram-meta-item">
                  <dt>{{ metaALabel() }}</dt>
                  <dd [innerHtml]="node.metaA | richText"></dd>
                </div>
              }
              @if (node.metaB) {
                <div class="lore-heptagram-meta-item">
                  <dt>{{ metaBLabel() }}</dt>
                  <dd [innerHtml]="node.metaB | richText"></dd>
                </div>
              }
            </dl>
          }

          <div class="lore-heptagram-body">
            <app-lore-blocks [blocks]="node.body" [nested]="true" />
          </div>

          @if (selected() !== 'center' && ringNodes().length >= 5) {
            <div class="lore-heptagram-relations">
              <div class="lore-heptagram-rel-group">
                <span class="lore-heptagram-rel-label is-ally">Allied</span>
                @for (ally of activeAllies(); track ally.index) {
                  <button
                    type="button"
                    [class]="'lore-heptagram-chip tone-' + ally.colorKey"
                    (click)="select(ally.index)"
                  >{{ plainLabel(ally.name) }}</button>
                }
              </div>
              <div class="lore-heptagram-rel-group">
                <span class="lore-heptagram-rel-label is-enemy">Enemy</span>
                @for (enemy of activeEnemies(); track enemy.index) {
                  <button
                    type="button"
                    [class]="'lore-heptagram-chip tone-' + enemy.colorKey"
                    (click)="select(enemy.index)"
                  >{{ plainLabel(enemy.name) }}</button>
                }
              </div>
            </div>
          }
        </div>
      }
    </section>
  `
})
export class LoreHeptagramComponent {
  readonly widget = input.required<LoreWidget>();
  readonly selected = signal<number | 'center'>(0);

  readonly cx = CX;
  readonly cy = CY;
  readonly radius = RADIUS;
  readonly haloId = `lore-heptagram-halo-${++nextHaloId}`;

  readonly title = computed(() => this.widget().attrs['title'] || 'The Sevenfold Cycle');
  readonly metaALabel = computed(() => this.widget().attrs['metaA'] || 'Metal');
  readonly metaBLabel = computed(() => this.widget().attrs['metaB'] || 'Gem');

  readonly ringNodes = computed<HeptagramNode[]>(() => {
    const sections = this.widget().sections.slice(0, 7);
    const count = sections.length || 1;
    return sections.map((section, index) => {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = +(CX + RADIUS * cos).toFixed(2);
      const y = +(CY + RADIUS * sin).toFixed(2);
      const labelX = +(CX + LABEL_RADIUS * cos).toFixed(2);
      // Slight vertical nudge so top/bottom labels clear the node cleanly
      const labelY = +(CY + LABEL_RADIUS * sin + (sin < -0.6 ? -2 : sin > 0.6 ? 10 : 4)).toFixed(2);
      const anchor: 'start' | 'middle' | 'end' = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';

      return {
        index,
        name: section.titles[0] || `Node ${index + 1}`,
        colorKey: this.normalizeKey(section.titles[1] || section.titles[0]),
        metaA: section.titles[2],
        metaB: section.titles[3],
        body: section.body,
        x,
        y,
        labelX,
        labelY,
        anchor
      };
    });
  });

  readonly centerNode = computed<HeptagramNode | null>(() => {
    const section = this.widget().sections[7];
    if (!section) {
      return null;
    }
    return {
      index: 7,
      name: section.titles[0] || 'Beyond the Seven',
      colorKey: this.normalizeKey(section.titles[1] || 'octarine'),
      metaA: section.titles[2],
      metaB: section.titles[3],
      body: section.body,
      x: CX,
      y: CY,
      labelX: CX,
      labelY: CY,
      anchor: 'middle'
    };
  });

  readonly allyEdges = computed<HeptagramEdge[]>(() => {
    const nodes = this.ringNodes();
    const n = nodes.length;
    if (n < 3) {
      return [];
    }
    return nodes.map((node, i) => {
      const next = nodes[(i + 1) % n];
      return { from: i, to: (i + 1) % n, x1: node.x, y1: node.y, x2: next.x, y2: next.y, kind: 'ally' };
    });
  });

  readonly enemyEdges = computed<HeptagramEdge[]>(() => {
    const nodes = this.ringNodes();
    const n = nodes.length;
    if (n < 5) {
      return [];
    }
    const step = Math.floor(n / 2);
    return nodes.map((node, i) => {
      const targetIndex = (i + step) % n;
      const target = nodes[targetIndex];
      return { from: i, to: targetIndex, x1: node.x, y1: node.y, x2: target.x, y2: target.y, kind: 'enemy' };
    });
  });

  readonly activeNode = computed<HeptagramNode | null>(() => {
    const current = this.selected();
    if (current === 'center') {
      return this.centerNode();
    }
    return this.ringNodes()[current] ?? this.ringNodes()[0] ?? null;
  });

  readonly activeAllies = computed<HeptagramNode[]>(() => {
    const current = this.selected();
    const nodes = this.ringNodes();
    const n = nodes.length;
    if (current === 'center' || n < 3) {
      return [];
    }
    return [nodes[(current - 1 + n) % n], nodes[(current + 1) % n]];
  });

  readonly activeEnemies = computed<HeptagramNode[]>(() => {
    const current = this.selected();
    const nodes = this.ringNodes();
    const n = nodes.length;
    if (current === 'center' || n < 5) {
      return [];
    }
    const step = Math.floor(n / 2);
    return [nodes[(current - step + n) % n], nodes[(current + step) % n]];
  });

  select(target: number | 'center'): void {
    this.selected.set(target);
  }

  onNodeSpace(event: Event, target: number | 'center'): void {
    event.preventDefault();
    this.select(target);
  }

  relationOf(index: number): 'selected' | 'ally' | 'enemy' | 'neutral' {
    const current = this.selected();
    if (current === 'center') {
      return 'neutral';
    }
    if (current === index) {
      return 'selected';
    }
    const n = this.ringNodes().length;
    const dist = Math.min((index - current + n) % n, (current - index + n) % n);
    if (dist === 1) {
      return 'ally';
    }
    if (dist === Math.floor(n / 2)) {
      return 'enemy';
    }
    return 'neutral';
  }

  isEdgeHighlighted(edge: HeptagramEdge): boolean {
    const current = this.selected();
    if (current === 'center') {
      return false;
    }
    return edge.from === current || edge.to === current;
  }

  isEdgeDimmed(edge: HeptagramEdge): boolean {
    const current = this.selected();
    if (current === 'center') {
      return true;
    }
    return edge.from !== current && edge.to !== current;
  }

  plainLabel(html: string): string {
    return html.replace(/<[^>]+>/g, '').trim();
  }

  private normalizeKey(raw: string): string {
    return this.plainLabel(raw).toLowerCase().replace(/[^a-z0-9-]/g, '');
  }
}
