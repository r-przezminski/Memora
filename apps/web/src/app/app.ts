import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

// Korzeń aplikacji: tylko gniazdo routera. Powłokę z menu dostają moduły 'auth' (rejestr modułów).
@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  template: '<router-outlet />',
})
export class App {}
