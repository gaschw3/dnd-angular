import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { faBook, faXmark } from '@fortawesome/free-solid-svg-icons';

import { IconComponent } from 'src/app/shared/icon/icon.component';

const BOOKS_URL = 'assets/data/brew/books.json';

interface AerthBook {
  title: string;
  blurb: string;
  // skill specialties and other table notes for reading it; not shown, some are for the GM only
  study?: string;
}

// easter egg: a book icon tucked in a corner pulls a random title off Aerth's shelves
// only loads once the icon is clicked (@defer on interaction), so it pulls a book straight away
@Component({
  imports: [IconComponent],
  selector: 'app-bookshelf',
  templateUrl: './bookshelf.component.html',
  styleUrls: ['./bookshelf.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BookshelfComponent {
  private static nextId = 0;

  readonly faBook = faBook;
  readonly faXmark = faXmark;
  readonly cardId = `bookshelf-card-${++BookshelfComponent.nextId}`;

  readonly book = signal<AerthBook | undefined>(undefined);
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('shelf');
  private books: AerthBook[] = [];

  constructor() {
    inject(HttpClient)
      .get<AerthBook[]>(BOOKS_URL)
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: books => {
          this.books = books;
          this.pull();
        },
        error: () => undefined
      });
    // the placeholder button that was clicked is gone, so hand focus to this one
    afterNextRender(() => this.button()?.nativeElement.focus());
  }

  // never the same book twice in a row
  pull(): void {
    const others = this.books.filter(book => book !== this.book());
    if (others.length) {
      this.book.set(others[Math.floor(Math.random() * others.length)]);
    }
  }

  close(): void {
    this.book.set(undefined);
  }
}
