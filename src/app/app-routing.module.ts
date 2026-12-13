
import { Routes } from '@angular/router';
import { AuthGuard } from './auth.guard';
import { MyHouseGuard } from './my-house.guard';
import { CodigoQrGuard } from './qr/codigo-qr.guard';
import { ReservationsGuard } from './reservations.guard';
import { ModuleGuard } from './module.guard';

export const routes: Routes = [
  { path: "login", loadComponent: () => import('./login/login.component').then(m => m.LoginComponent) },
  { path: "landing", loadComponent: () => import('./landing/landing.component').then(m => m.LandingComponent) },
  { path: "registro", loadComponent: () => import('./public-registration/public-registration.component').then(m => m.PublicRegistrationComponent) },
  { path: "", loadComponent: () => import('./dashboard/dashboard.component').then(m => m.DashboardComponent), canActivate: [AuthGuard] },
  { path: "history", loadComponent: () => import('./history/history.component').then(m => m.HistoryComponent), canActivate: [AuthGuard] },
  { path: "hb", loadComponent: () => import('./birthday/birthday.component').then(m => m.BirthdayComponent), canActivate: [AuthGuard] },
  { path: "settings", loadComponent: () => import('./settings/settings.component').then(m => m.SettingsComponent), canActivate: [AuthGuard] },
  { path: "users", loadComponent: () => import('./users/users.component').then(m => m.UsersComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'users' } },
  { path: "houses", loadComponent: () => import('./houses/houses.component').then(m => m.HousesComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'houses' } },
  {
    path: "vehicles",
    loadComponent: () => import('./vehicles/vehicles.component').then(m => m.VehiclesComponent),
    canActivate: [AuthGuard, ModuleGuard],
    data: { module: 'vehicles', defaultTab: 'residents' },
  },
  {
    path: "external-visits",
    loadComponent: () => import('./vehicles/vehicles.component').then(m => m.VehiclesComponent),
    canActivate: [AuthGuard, ModuleGuard],
    data: { module: 'external_visits', defaultTab: 'external' },
  },
  { path: "my-house", loadComponent: () => import('./my-house/my-house.component').then(m => m.MyHouseComponent), canActivate: [AuthGuard, MyHouseGuard] },
  { path: "pets", loadComponent: () => import('./pets/pets.component').then(m => m.PetsComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'pets' } },
  { path: "access-points", loadComponent: () => import('./access-points/access-points.component').then(m => m.AccessPointsComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'access_points' } },
  { path: "reservations", loadComponent: () => import('./reservations/reservations.component').then(m => m.ReservationsComponent), canActivate: [AuthGuard, ReservationsGuard] },
  { path: "calendar", redirectTo: "reservations", pathMatch: "full" },
  { path: "codigo-qr", loadComponent: () => import('./qr/codigo-qr-page.component').then(m => m.CodigoQrPageComponent), canActivate: [AuthGuard, CodigoQrGuard] },
  { path: "scanner", redirectTo: "codigo-qr", pathMatch: "full" },
  { path: "tutorials", loadComponent: () => import('./readonly/tutorial.component').then(m => m.TutorialComponent), canActivate: [AuthGuard] },
  { path: "documents", loadComponent: () => import('./readonly/documents.component').then(m => m.DocumentsComponent), canActivate: [AuthGuard] },
  { path: "emergency-contacts", loadComponent: () => import('./readonly/emergency-contacts.component').then(m => m.EmergencyContactsComponent), canActivate: [AuthGuard] },
  { path: "announcements", loadComponent: () => import('./announcements/announcements.component').then(m => m.AnnouncementsComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'announcements' } },
  { path: "surveys", loadComponent: () => import('./surveys/surveys.component').then(m => m.SurveysComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'surveys' } },
  { path: "incidents", loadComponent: () => import('./incidents/incidents.component').then(m => m.IncidentsComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'incidents' } },
  { path: "cameras", loadComponent: () => import('./cameras/cameras.component').then(m => m.CamerasComponent), canActivate: [AuthGuard, ModuleGuard], data: { module: 'cameras' } },
  //{ path: "", redirectTo: "/clientes", pathMatch: "full" },// Cuando es la raíz
  //{ path: "**", redirectTo: "/clientes" }
];
