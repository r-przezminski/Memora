import { Module } from '@nestjs/common';
import { CardsModule } from '../cards/cards.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { SchedulingModule } from '../scheduling/scheduling.module.js';
import { ExportService } from './export.service.js';
import { ExportsController, ImportsController } from './import-export.controller.js';
import { ImportService } from './import.service.js';

// Moduł import-export: import (etap 2c), eksport (2d), endpointy (2e). Pisze do tabel innych
// modułów wyłącznie przez ich publiczne serwisy (NotesService, OrganizationService, …).
@Module({
  imports: [CardsModule, IdentityModule, SchedulingModule],
  providers: [ImportService, ExportService],
  controllers: [ImportsController, ExportsController],
  exports: [ImportService, ExportService],
})
export class ImportExportModule {}
