import { Module } from '@nestjs/common';
import { NotesController } from './notes.controller.js';
import { NotesService } from './notes.service.js';

// Moduł cards: notatki i generowanie kart. Korzysta z publicznych serwisów organization
// (foldery, tagi) i library (źródło notatki), nie z ich tabel.

@Module({ providers: [NotesService], controllers: [NotesController], exports: [NotesService] })
export class CardsModule {}
