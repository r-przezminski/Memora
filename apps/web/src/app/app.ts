import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { FILTER_AST_VERSION } from '@memora/filters';
import { RATINGS } from '@memora/scheduling';

// Szkielet powłoki aplikacji. Właściwy layout, rejestr modułów i trasy powstaną w fazie 4.
@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('Memora');
  protected readonly filterAstVersion = FILTER_AST_VERSION;
  protected readonly ratingCount = RATINGS.length;
}
