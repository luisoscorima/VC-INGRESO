import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { DashboardComponent } from './dashboard/dashboard.component';
import { LandingComponent } from './landing/landing.component';
import { WebcamComponent } from './webcam/webcam.component';
import { PublicRegistrationComponent } from './public-registration/public-registration.component';
import { SpartanSharedModule } from './ui/spartan-shared.module';
import { PageShellComponent } from './ui/page-shell.component';
import { PhotoSourcePickerComponent } from './shared/photo-source-picker/photo-source-picker.component';

const RESIDUAL_DECLARATIONS = [
  LandingComponent,
  WebcamComponent,
  PublicRegistrationComponent,
];

/**
 * Módulo residual: declara los componentes que aún no son standalone
 * para que el router-outlet de AppComponent pueda crearlos.
 * No arranca la aplicación.
 */
@NgModule({
  declarations: RESIDUAL_DECLARATIONS,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    SpartanSharedModule,
    PageShellComponent,
    PhotoSourcePickerComponent,
    DashboardComponent,
  ],
  exports: [...RESIDUAL_DECLARATIONS, DashboardComponent],
})
export class AppSharedModule {}
