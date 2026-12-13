import { Component, ElementRef, afterRenderEffect, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, catchError, map, of, switchMap } from 'rxjs';
import {
  faArrowLeft,
  faBookOpen,
  faChevronLeft,
  faChevronRight,
  faClock,
  faCompass,
  faExpand,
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
import { loadStylesheet } from 'src/app/shared/helpers/stylesheet';
import { BookmarksService } from 'src/app/shared/services/bookmarks.service';
import { DndDataService } from 'src/app/shared/services/dnd-data.service';
import { LoreBlocksComponent } from '../lore-blocks/lore-blocks.component';
import { LoreLightbox } from '../lore-lightbox';

@Component({
  selector: 'app-lore-reader',
  imports: [RouterLink, RichTextPipe, IconComponent, LoreBlocksComponent],
  providers: [LoreLightbox],
  templateUrl: './lore-reader.component.html'
})
export class LoreReaderComponent {
  readonly faArrowLeft = faArrowLeft;
  readonly faBookOpen = faBookOpen;
  readonly faChevronLeft = faChevronLeft;
  readonly faChevronRight = faChevronRight;
  readonly faClock = faClock;
  readonly faCompass = faCompass;
  readonly faExpand = faExpand;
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
  private readonly data = inject(DndDataService);
  private readonly titleService = inject(Title);
  readonly bookmarks = inject(BookmarksService);

  readonly loading = signal(true);
  readonly lightbox = inject(LoreLightbox).image;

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
          catchError(() => of(undefined)),
          map(art => {
            this.loading.set(false);
            return art;
          })
        );
      })
    ),
    { initialValue: undefined }
  );

  readonly facts = computed(() => Object.entries(this.article()?.facts ?? {}));
  readonly hasSidebar = computed(() => {
    const art = this.article();
    if (!art) {
      return false;
    }
    return (
      this.facts().length > 0 ||
      art.toc.length > 1 ||
      art.mentionedPlaces.length > 0 ||
      art.backlinks.length > 0
    );
  });

  private readonly lightboxDialog = viewChild<ElementRef<HTMLDialogElement>>('lightboxDialog');

  readonly isPinned = computed(() => {
    const art = this.article();
    return art ? this.bookmarks.isBookmarked(`/lore/${art.id}`) : false;
  });

  constructor() {
    loadStylesheet('lore.css').pipe(catchError(() => EMPTY), takeUntilDestroyed()).subscribe();
    effect(() => {
      const art = this.article();
      if (art) {
        this.titleService.setTitle(`${art.title} · Lore`);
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
