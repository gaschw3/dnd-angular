import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, afterRenderEffect, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, map, of, switchMap } from 'rxjs';
import {
  faArrowLeft,
  faBookOpen,
  faChevronDown,
  faChevronLeft,
  faChevronRight,
  faClock,
  faCompass,
  faExpand,
  faEyeSlash,
  faFeatherPointed,
  faLink,
  faList,
  faLocationDot,
  faTag,
  faThumbtack,
  faXmark
} from '@fortawesome/free-solid-svg-icons';

import {
  LORE_CATEGORY_LABELS,
  LORE_CATEGORY_SINGULAR,
  LoreArticle,
  loreSubtitle
} from 'src/app/models/lore';
import { RichTextPipe } from 'src/app/pipes/rich-text.pipe';
import { IconComponent } from 'src/app/shared/icon/icon.component';
import { showServerError } from 'src/app/shared/helpers/navigation';
import { loadStylesheet } from 'src/app/shared/helpers/stylesheet';
import { BookmarksService } from 'src/app/shared/services/bookmarks.service';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';
import { LoreLightbox } from '../lore-lightbox';

@Component({
  selector: 'app-lore-reader',
  imports: [NgTemplateOutlet, RouterLink, RichTextPipe, IconComponent, LoreBlocksComponent],
  providers: [LoreLightbox],
  templateUrl: './lore-reader.component.html'
})
export class LoreReaderComponent {
  readonly faArrowLeft = faArrowLeft;
  readonly faBookOpen = faBookOpen;
  readonly faChevronDown = faChevronDown;
  readonly faChevronLeft = faChevronLeft;
  readonly faChevronRight = faChevronRight;
  readonly faClock = faClock;
  readonly faCompass = faCompass;
  readonly faExpand = faExpand;
  readonly faEyeSlash = faEyeSlash;
  readonly faFeatherPointed = faFeatherPointed;
  readonly faLink = faLink;
  readonly faList = faList;
  readonly faLocationDot = faLocationDot;
  readonly faTag = faTag;
  readonly faThumbtack = faThumbtack;
  readonly faXmark = faXmark;

  readonly categoryLabels = LORE_CATEGORY_LABELS;
  readonly categorySingular = LORE_CATEGORY_SINGULAR;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly data = inject(DndDataService);
  private readonly titleService = inject(Title);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly bookmarks = inject(BookmarksService);

  readonly loading = signal(true);
  readonly lightbox = inject(LoreLightbox).image;
  readonly notePositions = signal<Record<number, number>>({});
  readonly railMinHeight = signal<number | null>(null);

  readonly article = toSignal(
    this.route.paramMap.pipe(
      map(params => params.get('slug') ?? ''),
      switchMap(slug => {
        this.loading.set(true);
        if (!slug) {
          this.loading.set(false);
          return of<LoreArticle | undefined>(undefined);
        }
        return this.data.getLoreArticle(slug).pipe(
          map(art => {
            this.loading.set(false);
            return art;
          }),
          catchError(() => {
            showServerError(this.router);
            return EMPTY;
          })
        );
      })
    ),
    { initialValue: undefined }
  );

  readonly facts = computed(() => Object.entries(this.article()?.facts ?? {}));
  readonly notes = computed(() => this.article()?.notes ?? []);
  readonly hasTopRailMeta = computed(() => {
    const art = this.article();
    return !!art && (this.facts().length > 0 || art.toc.length > 1);
  });
  readonly hasBottomRailMeta = computed(() => {
    const art = this.article();
    return !!art && (art.mentionedPlaces.length > 0 || art.backlinks.length > 0);
  });
  readonly hasRailMeta = computed(() => this.hasTopRailMeta() || this.hasBottomRailMeta());
  readonly hasSidebar = computed(() => this.hasRailMeta() || this.notes().length > 0);
  readonly hasMobileBottomRail = computed(() => this.hasBottomRailMeta() || this.notes().length > 0);
  readonly mobileMetaLabel = computed(() => {
    const art = this.article();
    if (!art) {
      return '';
    }
    const parts: string[] = [];
    if (this.facts().length) {
      parts.push('At a Glance');
    }
    if (art.toc.length > 1) {
      parts.push('On This Page');
    }
    return parts.join(' · ');
  });

  private readonly lightboxDialog = viewChild<ElementRef<HTMLDialogElement>>('lightboxDialog');
  private readonly mobileMetaEl = viewChild<ElementRef<HTMLDetailsElement>>('mobileMetaEl');
  private readonly proseCol = viewChild<ElementRef<HTMLElement>>('proseCol');
  private readonly railEl = viewChild<ElementRef<HTMLElement>>('railEl');
  private readonly railMeta = viewChild<ElementRef<HTMLElement>>('railMeta');

  readonly isPinned = computed(() => {
    const art = this.article();
    return art ? this.bookmarks.isBookmarked(`/lore/${art.id}`) : false;
  });

  constructor() {
    loadStylesheet('lore.css').pipe(catchError(() => EMPTY), takeUntilDestroyed()).subscribe();
    effect(() => {
      const art = this.article();
      const details = this.mobileMetaEl()?.nativeElement;
      if (details) {
        details.open = false;
      }
      if (art) {
        this.titleService.setTitle(art.draft ? `[Draft] ${art.title} · Lore` : `${art.title} · Lore`);
      } else if (!this.loading()) {
        this.titleService.setTitle('Entry Not Found · Lore');
      }
    });

    afterRenderEffect(() => {
      const dialog = this.lightboxDialog()?.nativeElement;
      if (dialog && !dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    });

    afterRenderEffect(onCleanup => {
      const notes = this.notes();
      const prose = this.proseCol()?.nativeElement;
      const rail = this.railEl()?.nativeElement;
      if (!notes.length || !prose || !rail) {
        this.notePositions.set({});
        this.railMinHeight.set(null);
        return;
      }

      const schedule = () => this.layoutMarginNotes();
      schedule();
      const rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(schedule) : 0;

      const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
      observer?.observe(prose);
      observer?.observe(rail);
      window.addEventListener('resize', schedule);

      onCleanup(() => {
        if (rafId) {
          cancelAnimationFrame(rafId);
        }
        observer?.disconnect();
        window.removeEventListener('resize', schedule);
      });
    });
  }

  jumpToNote(number: string): void {
    this.focusNoteTarget(`.lore-sidenote[value="${number}"]`);
  }

  onNoteClick(event: Event, number: number): void {
    const target = event.target as HTMLElement;
    const redacted = target.closest('.lore-redacted-inline');
    if (redacted) {
      redacted.classList.toggle('is-revealed');
      return;
    }
    if (target.closest('a')) {
      return;
    }
    this.focusNoteTarget(`.lore-sidenote-ref[value="${number}"]`);
  }

  onNoteKey(event: Event, number: number): void {
    if ((event.target as HTMLElement).matches('.lore-sidenote')) {
      event.preventDefault();
      this.onNoteClick(event, number);
    }
  }

  private focusNoteTarget(selector: string): void {
    const destination = this.host.querySelector<HTMLElement>(selector);
    if (!destination) {
      return;
    }
    for (const el of this.host.querySelectorAll('.lore-sidenote.is-active, .lore-sidenote-ref.is-active')) {
      el.classList.remove('is-active');
    }
    destination.classList.add('is-active');
    destination.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }

  // Aligns each margin note with its inline callout on desktop, pushing down to clear sidebar boxes and earlier notes
  private layoutMarginNotes(): void {
    const prose = this.proseCol()?.nativeElement;
    const rail = this.railEl()?.nativeElement;
    if (!prose || !rail || typeof window === 'undefined' || !window.matchMedia?.('(min-width: 1200px)').matches) {
      this.notePositions.set({});
      this.railMinHeight.set(null);
      return;
    }

    const railRect = rail.getBoundingClientRect();
    const meta = this.railMeta()?.nativeElement;
    let minTop = meta && meta.offsetHeight > 0 ? meta.offsetTop + meta.offsetHeight + 16 : 0;
    const positions: Record<number, number> = {};

    for (const noteEl of rail.querySelectorAll<HTMLElement>('.lore-sidenote')) {
      const value = noteEl.getAttribute('value');
      const num = Number(value);
      if (!value || !Number.isFinite(num)) {
        continue;
      }
      const refEl = prose.querySelector<HTMLElement>(`.lore-sidenote-ref[value="${value}"]`);
      const desiredTop = refEl ? refEl.getBoundingClientRect().top - railRect.top - 4 : minTop;
      const top = Math.max(Math.round(desiredTop), Math.round(minTop));
      positions[num] = top;
      minTop = top + noteEl.offsetHeight + 12;
    }

    this.notePositions.set(positions);
    this.railMinHeight.set(Math.ceil(minTop));
  }

  togglePin(): void {
    const art = this.article();
    if (!art) {
      return;
    }
    this.bookmarks.toggle({
      id: `lore:${art.id}`,
      name: art.title,
      category: 'Lore',
      route: `/lore/${art.id}`,
      subtitle: loreSubtitle(art)
    });
  }

  openHeroLightbox(): void {
    const hero = this.article()?.hero;
    if (!hero) {
      return;
    }
    this.lightbox.set({
      src: hero.src,
      alt: hero.alt,
      caption: hero.caption
    });
  }

  closeLightbox(): void {
    this.lightbox.set(null);
  }

  onLightboxBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeLightbox();
    }
  }
}
