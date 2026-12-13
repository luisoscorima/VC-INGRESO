import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { WebcamComponent } from './webcam/webcam.component';
import { SpartanSharedModule } from './ui/spartan-shared.module';
import { PageShellComponent } from './ui/page-shell.component';
import { PhotoSourcePickerComponent } from './shared/photo-source-picker/photo-source-picker.component';

const RESIDUAL_DECLARATIONS = [
  WebcamComponent,
];

/**
 * Módulo residual: declara los componentes que aún no son standalone
 * para que el router-outlet de AppComponent pueda crearlos.
 * No arranca la aplicación.
 */
@NgModule({
  exports: RESIDUAL_DECLARATIONS,
  declarations: RESIDUAL_DECLARATIONS,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SpartanSharedModule,
    PageShellComponent,
    PhotoSourcePickerComponent,
  ],
})
export class AppSharedModule {}
