import { Global, Module } from '@nestjs/common';
import { FolderContentRegistry } from '../common/folder-content.js';
import {
  FoldersController,
  SavedFiltersController,
  TagsController,
} from './organization.controller.js';
import { OrganizationService } from './organization.service.js';

// Moduł organization: foldery (drzewo z domknięciem), tagi, zapisane filtry.
// Eksportuje OrganizationService (sprawdzanie własności folderów i tagów dla innych modułów)
// oraz FolderContentRegistry (moduły z zawartością folderów rejestrują politykę usuwania).

@Global()
@Module({
  providers: [OrganizationService, FolderContentRegistry],
  controllers: [FoldersController, TagsController, SavedFiltersController],
  exports: [OrganizationService, FolderContentRegistry],
})
export class OrganizationModule {}
