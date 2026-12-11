import { Module } from '@nestjs/common';
import { QueryController } from './query.controller.js';

// Moduł filters: listy kart i zasobów z filtrem (kompilator SQL z fazy 0).
@Module({ controllers: [QueryController] })
export class FiltersModule {}
