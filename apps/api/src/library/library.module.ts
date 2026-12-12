import { Global, Module } from '@nestjs/common';
import { ResourcesController } from './library.controller.js';
import { LibraryService } from './library.service.js';
import { ResourceFilesService } from './resource-files.service.js';
import { ResourceLinksService } from './resource-links.service.js';

// Moduł library: zasoby biblioteki. Eksportuje LibraryService (sprawdzanie własności zasobu,
// np. źródła notatki).

@Global()
@Module({
  providers: [LibraryService, ResourceFilesService, ResourceLinksService],
  controllers: [ResourcesController],
  exports: [LibraryService],
})
export class LibraryModule {}
