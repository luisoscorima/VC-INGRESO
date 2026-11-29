import { AfterViewInit, Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Vehicle } from '../vehicle';
import { House } from '../house';
import { initFlowbite } from 'flowbite';
import { EntranceService } from '../entrance.service';
import { ExternalVehicle, EXTERNAL_VISIT_DURATION_OPTIONS, EXTERNAL_VISIT_MAX_PHOTOS, EXTERNAL_VISIT_TYPE_VALUES, ExternalVisitCatalogAssignment, buildExternalVisitLookupQuery, normalizeExternalVisitPhotoUrls, syncExternalVisitPhotoFields } from '../externalVehicle';
import { ToastrService } from 'ngx-toastr';
import { ApiService } from '../api.service';
import { NavPermissionService } from '../nav-permission.service';
import { ExpandableRowId, isExpandableRowOpen, toggleExpandableRow } from '../shared/expandable-row';
import { PublicRegistrationService } from '../public-registration/public-registration.service';
import {
  VEHICLE_TYPE_VALUES,
  vehicleTypeRequiresLicensePlate,
  vehicleTypeRequiresVehiclePhoto
} from '../vehicle-types';
import {
  PERUVIAN_LICENSE_PLATE_ERROR,
  isValidPeruvianLicensePlate,
  normalizePeruvianLicensePlate,
} from '../shared/license-plate';
import {
  IDENTITY_DOCUMENT_TYPES,
  canLookupReniec,
  identityDocumentError,
  isValidIdentityDocument,
  normalizeIdentityDocument,
} from '../shared/identity-document';
import { compressImageFile, MOBILE_PHOTO_COMPRESS } from '../shared/compress-image';
import { UsersService } from '../users.service';
import {
  LABEL_STATUS_SYSTEM,
  LABEL_STATUS_VALIDATED,
  STATUS_VALIDATED,
  isRegistroActivo as checkRegistroActivo,
  toggleRegistroValue,
} from '../shared/entity-status';

type VehiclesPageSection = 'residents' | 'external';

@Component({
  selector: 'app-vehicles',
  templateUrl: './vehicles.component.html',
  styleUrls: ['./vehicles.component.css']
})
export class VehiclesComponent implements OnInit, AfterViewInit{

  vehicles: Vehicle[] = [];
  vehicleToAdd: Vehicle = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
  vehicleToEdit: Vehicle = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');

  types: string[] = [...VEHICLE_TYPE_VALUES];
  categories: string[] = ['PROPIETARIO','RESIDENTE','INVITADO','INQUILINO'];
  status: string[] = [...STATUS_VALIDATED];
  readonly labelStatusValidated = LABEL_STATUS_VALIDATED;
  readonly labelStatusSystem = LABEL_STATUS_SYSTEM;
  
  vehicleTypeIcons: { [key: string]: string } = {
    'MOTOCICLETA': 'two_wheeler',
    'MOTOTAXI': 'two_wheeler',
    'MOTO ELECTRICA': 'two_wheeler',
    'AUTOMOVIL': 'directions_car',
    'CAMIONETA': 'local_shipping',
    'CAMION': 'local_shipping',
    'MINIVAN': 'directions_bus',
    'MINI BUS': 'directions_bus',
    'BICICLETA': 'two_wheeler',
    'FURGONETA': 'local_shipping'
  };

  uploadingNewVehiclePhoto = false;
  compressingNewVehiclePhoto = false;
  uploadingNewExternalVehiclePhoto = false;
  uploadingEditExternalVehiclePhoto = false;
  compressingNewExternalVehiclePhoto = false;
  compressingEditExternalVehiclePhoto = false;
  readonly externalVisitMaxPhotos = EXTERNAL_VISIT_MAX_PHOTOS;
  lookingUpExternalReniec = false;

  houses: House[] = [];
  
  externalVehicleTypeIcons: { [key: string]: string } = {
    'TAXI': 'directions_car',
    'COLECTIVO': 'directions_bus',
    'MOTOTAXI': 'two_wheeler',
    'MOTORIZADO': 'two_wheeler',
    'DELIVERY': 'local_shipping',
    'VISITA': 'person',
    'PROVEEDOR': 'store',
    'MUDANZA': 'luggage',
  };

  externalVehicles: ExternalVehicle[] = [];
  externalVehicleToAdd: ExternalVehicle = new ExternalVehicle('','','','','','','','');
  externalVehicleToEdit: ExternalVehicle = new ExternalVehicle('','','','','','','','');
  temp_visit_type: string[] = [...EXTERNAL_VISIT_TYPE_VALUES];
  readonly externalDocumentTypes = IDENTITY_DOCUMENT_TYPES;
  readonly externalDurationOptions = EXTERNAL_VISIT_DURATION_OPTIONS;
  /** null = no autorizar ingreso (solo padrón). */
  externalDurationMinutes: number | null = null;
  externalStaffHouseId = 0;

  searchTerm: string = '';
  externalSearchTerm: string = '';
  selectedBlock: string = '';
  selectedLot: string = '';
  externalSelectedBlock: string = '';
  externalSelectedLot: string = '';
  residentCurrentPage: number = 1;
  residentPageSize: number = 10;
  externalCurrentPage: number = 1;
  externalPageSize: number = 10;
  pageSizeOptions: number[] = [10, 25, 50, 100];

  expandedResidentRowId: ExpandableRowId = null;
  expandedExternalRowId: ExpandableRowId = null;
  readonly residentTableColspan = 7;
  readonly externalTableColspan = 11;

  showViewPhotoDialog = false;
  viewPhotoUrl: string | null = null;
  viewPhotoTitle = '';
  currentSection: VehiclesPageSection = 'residents';

  constructor(
    private entranceService: EntranceService,
    private toastr: ToastrService,
    private api: ApiService,
    private publicReg: PublicRegistrationService,
    private navPerm: NavPermissionService,
    private route: ActivatedRoute,
    private usersService: UsersService,
  ){}

  get showResidentVehiclesTab(): boolean {
    return this.navPerm.canView('vehicles');
  }

  get showStaffExternalVehiclesTab(): boolean {
    return this.navPerm.canView('external_visits');
  }

  get canEditExternalVisits(): boolean {
    return this.navPerm.canManage('external_visits');
  }

  get canManageVehiclesCrud(): boolean {
    return this.navPerm.canManage('vehicles');
  }

  get pageTitle(): string {
    if (this.currentSection === 'external') {
      return 'Visitas externas';
    }
    return 'Vehiculos';
  }

  get pageDescription(): string {
    if (this.currentSection === 'external') {
      return 'Padrón global de visitas externas (vecinos y staff), con sus convocatorias a casas.';
    }
    return 'Gestiona los vehículos residentes registrados en el condominio.';
  }

  get showResidentVehiclesView(): boolean {
    return this.currentSection === 'residents' && this.showResidentVehiclesTab;
  }

  get showExternalVehiclesView(): boolean {
    return this.currentSection === 'external' && this.showStaffExternalVehiclesTab;
  }

  ngOnInit(): void {
    this.route.data.subscribe((data) => {
      this.resolveCurrentSection((data['defaultTab'] as VehiclesPageSection | undefined) ?? 'residents');
    });
    if (this.showResidentVehiclesTab) {
      this.entranceService.getAllVehicles().subscribe({
        next: (res: any) => {
          this.vehicles = Array.isArray(res) ? res : (res?.data ?? []);
        },
        error: (err) => { console.error('Error obteniendo vehículos:', err); }
      });
    }
    this.entranceService.getAllHouses().subscribe({
      next: (res: any) => {
        this.houses = Array.isArray(res) ? res : (res?.data ?? []);
      },
      error: (err) => { console.error('Error obteniendo casas:', err); }
    });
    this.reloadExternalVehicles();
  }

  private resolveCurrentSection(routeDefault: VehiclesPageSection = 'residents'): void {
    if (routeDefault === 'external' && this.showStaffExternalVehiclesTab) {
      this.currentSection = 'external';
      return;
    }
    if (routeDefault === 'residents' && this.showResidentVehiclesTab) {
      this.currentSection = 'residents';
      return;
    }
    if (this.showStaffExternalVehiclesTab) {
      this.currentSection = 'external';
      return;
    }
    this.currentSection = 'residents';
  }

  private reloadExternalVehicles(): void {
    if (!this.showStaffExternalVehiclesTab) {
      this.externalVehicles = [];
      return;
    }
    this.entranceService.getAllExternalVehicles().subscribe({
      next: (res: any) => {
        this.externalVehicles = Array.isArray(res) ? res : (res?.data ?? []);
      },
      error: (err) => { console.error('Error obteniendo vehículos externos:', err); }
    });
  }

  private isFlowbiteInitialized = false;

  ngAfterViewInit(): void {
    if (this.isFlowbiteInitialized) return;
    // Flowbite vincula eventos en base al DOM disponible. Como los permisos
    // se resuelven async, inicializamos después de cargar permisos y con un tick extra.
    this.navPerm.load().subscribe(() => {
      setTimeout(() => {
        initFlowbite();
        this.isFlowbiteInitialized = true;
      }, 0);
    });
  }
//VEHÍCULOS DE RESIDENTES

  requiresVehiclePlateType(type: string | undefined): boolean {
    return vehicleTypeRequiresLicensePlate(type);
  }

  requiresVehiclePhotoType(type: string | undefined): boolean {
    return vehicleTypeRequiresVehiclePhoto(type);
  }

  onNewVehicleTypeChange(): void {
    if (vehicleTypeRequiresLicensePlate(this.vehicleToAdd.type_vehicle)) {
      return;
    }
    this.vehicleToAdd.license_plate = '';
  }

  onEditVehicleTypeChange(): void {
    if (vehicleTypeRequiresLicensePlate(this.vehicleToEdit.type_vehicle)) {
      return;
    }
    this.vehicleToEdit.license_plate = '';
  }

  onNewVehiclePhotoPick(file: File): void {
    void this.uploadNewVehiclePhoto(file);
  }

  private async uploadNewVehiclePhoto(file: File): Promise<void> {
    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }
    this.compressingNewVehiclePhoto = true;
    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }
    this.compressingNewVehiclePhoto = false;
    this.uploadingNewVehiclePhoto = true;
    this.publicReg.uploadVehiclePhoto(ready, { skipCompress: true }).subscribe({
      next: (res) => {
        this.uploadingNewVehiclePhoto = false;
        if (res.success && res.photo_url) {
          this.vehicleToAdd.photo_url = res.photo_url;
          this.toastr.success('Foto del vehículo cargada.');
        } else {
          this.toastr.error(res.error || 'Error al subir la foto.');
        }
      },
      error: (err) => {
        this.uploadingNewVehiclePhoto = false;
        this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
      }
    });
  }

  onNewExternalVehiclePhotoPick(file: File): void {
    void this.uploadExternalVehiclePhoto(file, 'add');
  }

  onEditExternalVehiclePhotoPick(file: File): void {
    void this.uploadExternalVehiclePhoto(file, 'edit');
  }

  private async uploadExternalVehiclePhoto(file: File, mode: 'add' | 'edit'): Promise<void> {
    if (!file?.type.startsWith('image/')) {
      this.toastr.warning('Seleccione una imagen (JPG, PNG o GIF).');
      return;
    }
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    syncExternalVisitPhotoFields(target);
    if ((target.photo_urls?.length ?? 0) >= this.externalVisitMaxPhotos) {
      this.toastr.warning(`Máximo ${this.externalVisitMaxPhotos} fotos.`);
      return;
    }
    if (mode === 'add') {
      this.compressingNewExternalVehiclePhoto = true;
    } else {
      this.compressingEditExternalVehiclePhoto = true;
    }

    let ready = file;
    try {
      ready = await compressImageFile(file, MOBILE_PHOTO_COMPRESS);
    } catch {
      this.toastr.warning('No se pudo optimizar la foto; se usará el original.');
    }

    if (mode === 'add') {
      this.compressingNewExternalVehiclePhoto = false;
      this.uploadingNewExternalVehiclePhoto = true;
    } else {
      this.compressingEditExternalVehiclePhoto = false;
      this.uploadingEditExternalVehiclePhoto = true;
    }

    this.publicReg.uploadVehiclePhoto(ready, { skipCompress: true }).subscribe({
      next: (res) => {
        if (mode === 'add') {
          this.uploadingNewExternalVehiclePhoto = false;
        } else {
          this.uploadingEditExternalVehiclePhoto = false;
        }
        if (res.success && res.photo_url) {
          const urls = normalizeExternalVisitPhotoUrls(target);
          urls.push(res.photo_url);
          target.photo_urls = urls.slice(0, this.externalVisitMaxPhotos);
          target.photo_url = target.photo_urls[0];
          this.toastr.success('Foto de la visita cargada.');
        } else {
          this.toastr.error(res.error || 'Error al subir la foto.');
        }
      },
      error: (err) => {
        if (mode === 'add') {
          this.uploadingNewExternalVehiclePhoto = false;
        } else {
          this.uploadingEditExternalVehiclePhoto = false;
        }
        this.toastr.error(err?.error?.error || err?.message || 'Error al subir la foto.');
      },
    });
  }

  externalVehiclePhotoUrls(mode: 'add' | 'edit'): string[] {
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    return normalizeExternalVisitPhotoUrls(target);
  }

  canAddExternalVehiclePhoto(mode: 'add' | 'edit'): boolean {
    return this.externalVehiclePhotoUrls(mode).length < this.externalVisitMaxPhotos;
  }

  removeExternalVehiclePhoto(mode: 'add' | 'edit', index: number): void {
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    const urls = normalizeExternalVisitPhotoUrls(target);
    urls.splice(index, 1);
    target.photo_urls = urls;
    target.photo_url = urls[0];
  }

  clearExternalVehiclePhoto(mode: 'add' | 'edit'): void {
    const target = mode === 'add' ? this.externalVehicleToAdd : this.externalVehicleToEdit;
    target.photo_url = undefined;
    target.photo_urls = [];
  }

  newVehicle(){
    document.getElementById('vehicles-new-vehicle-button')?.click();
  }

  editVehicle(vehicle:Vehicle){
    this.vehicleToEdit = vehicle;
    document.getElementById('vehicles-edit-vehicle-button')?.click();
  }

  get filteredVehicles(): Vehicle[] {
    if (!this.searchTerm.trim() && !this.selectedBlock && !this.selectedLot) {
      return this.vehicles;
    }
    const search = this.searchTerm.toLowerCase();
    return this.vehicles.filter(v => {
      const matchesSearch = !this.searchTerm.trim() ||
        v.type_vehicle.toLowerCase().includes(search) ||
        (v.license_plate ?? '').toString().toLowerCase().includes(search);
      
      const house = this.houses.find(h => h.house_id === v.house_id);
      const blockVal = (house?.block_house ?? '').toString();
      const lotVal = (house?.lot ?? '').toString();
      
      const matchesBlock = !this.selectedBlock || blockVal === this.selectedBlock;
      const matchesLot = !this.selectedLot || lotVal === this.selectedLot;
      
      return matchesSearch && matchesBlock && matchesLot;
    });
  }

  get filteredExternalVehicles(): ExternalVehicle[] {
    if (!this.externalSearchTerm.trim() && !this.externalSelectedBlock && !this.externalSelectedLot) {
      return this.externalVehicles;
    }
    const search = this.externalSearchTerm.toLowerCase();
    return this.externalVehicles.filter(ev => {
      const matchesSearch = !this.externalSearchTerm.trim() ||
        (ev.temp_visit_type || '').toLowerCase().includes(search) ||
        (ev.temp_visit_plate || '').toLowerCase().includes(search) ||
        (ev.temp_visit_name && ev.temp_visit_name.toLowerCase().includes(search)) ||
        (ev.temp_visit_company && ev.temp_visit_company.toLowerCase().includes(search)) ||
        (ev.temp_visit_doc && ev.temp_visit_doc.toLowerCase().includes(search));
      // Visitas temporales no van ligadas a un lote; filtros Mz/Lt no aplican salvo que añadas otro modelo.
      return matchesSearch;
    });
  }

  get uniqueBlocks(): string[] {
    return [...new Set(this.houses.map(h => h.block_house.toString()))].sort();
  }

  get uniqueLots(): string[] {
    const filtered = this.selectedBlock 
      ? this.houses.filter(h => h.block_house.toString() === this.selectedBlock)
      : this.houses;
    return [...new Set(filtered.map(h => h.lot.toString()))].sort((a, b) => parseInt(a) - parseInt(b));
  }

  get uniqueExternalBlocks(): string[] {
    return [...new Set(this.houses.map(h => h.block_house.toString()))].sort();
  }

  get uniqueExternalLots(): string[] {
    const filtered = this.externalSelectedBlock 
      ? this.houses.filter(h => h.block_house.toString() === this.externalSelectedBlock)
      : this.houses;
    return [...new Set(filtered.map(h => h.lot.toString()))].sort((a, b) => parseInt(a) - parseInt(b));
  }

  get vehiclesTotalPages(): number {
    return Math.max(1, Math.ceil(this.filteredVehicles.length / this.residentPageSize));
  }

  get paginatedVehicles(): Vehicle[] {
    const safePage = Math.min(this.residentCurrentPage, this.vehiclesTotalPages);
    if (safePage !== this.residentCurrentPage) {
      this.residentCurrentPage = safePage;
    }
    const start = (safePage - 1) * this.residentPageSize;
    return this.filteredVehicles.slice(start, start + this.residentPageSize);
  }

  get externalVehiclesTotalPages(): number {
    return Math.max(1, Math.ceil(this.filteredExternalVehicles.length / this.externalPageSize));
  }

  get paginatedExternalVehicles(): ExternalVehicle[] {
    const safePage = Math.min(this.externalCurrentPage, this.externalVehiclesTotalPages);
    if (safePage !== this.externalCurrentPage) {
      this.externalCurrentPage = safePage;
    }
    const start = (safePage - 1) * this.externalPageSize;
    return this.filteredExternalVehicles.slice(start, start + this.externalPageSize);
  }

  onResidentPageSizeChange(): void {
    this.residentCurrentPage = 1;
    this.expandedResidentRowId = null;
  }

  previousResidentPage(): void {
    if (this.residentCurrentPage > 1) {
      this.residentCurrentPage -= 1;
      this.expandedResidentRowId = null;
    }
  }

  nextResidentPage(): void {
    if (this.residentCurrentPage < this.vehiclesTotalPages) {
      this.residentCurrentPage += 1;
      this.expandedResidentRowId = null;
    }
  }

  onExternalPageSizeChange(): void {
    this.externalCurrentPage = 1;
    this.expandedExternalRowId = null;
  }

  previousExternalPage(): void {
    if (this.externalCurrentPage > 1) {
      this.externalCurrentPage -= 1;
      this.expandedExternalRowId = null;
    }
  }

  nextExternalPage(): void {
    if (this.externalCurrentPage < this.externalVehiclesTotalPages) {
      this.externalCurrentPage += 1;
      this.expandedExternalRowId = null;
    }
  }

  getResidentRowId(v: Vehicle): string | number {
    return v.vehicle_id ?? `${v.type_vehicle}-${v.license_plate}`;
  }

  isResidentRowOpen(v: Vehicle): boolean {
    return isExpandableRowOpen(this.expandedResidentRowId, this.getResidentRowId(v));
  }

  toggleResidentRow(v: Vehicle): void {
    this.expandedResidentRowId = toggleExpandableRow(this.expandedResidentRowId, this.getResidentRowId(v));
  }

  getExternalRowId(ev: ExternalVehicle): string | number {
    return ev.id ?? ev.temp_visit_id ?? `${ev.temp_visit_plate}-${ev.temp_visit_name}`;
  }

  isExternalRowOpen(ev: ExternalVehicle): boolean {
    return isExpandableRowOpen(this.expandedExternalRowId, this.getExternalRowId(ev));
  }

  toggleExternalRow(ev: ExternalVehicle): void {
    this.expandedExternalRowId = toggleExpandableRow(this.expandedExternalRowId, this.getExternalRowId(ev));
  }

  openViewPhoto(vehicle: Vehicle): void {
    this.viewPhotoUrl = this.api.getPhotoUrl(vehicle.photo_url!);
    const pl = (vehicle.license_plate ?? '').toString().trim();
    this.viewPhotoTitle = pl ? `Vehículo ${pl}` : `Vehículo (${vehicle.type_vehicle || '—'})`;
    this.showViewPhotoDialog = true;
  }

  openExternalVisitPhoto(ev: ExternalVehicle): void {
    if (!ev.photo_url) {
      return;
    }
    this.viewPhotoUrl = this.api.getPhotoUrl(ev.photo_url);
    const plate = (ev.temp_visit_plate || '').trim();
    const name = (ev.temp_visit_name || '').trim();
    this.viewPhotoTitle = plate
      ? `Visita externa ${plate}`
      : (name ? `Visita externa — ${name}` : 'Visita externa');
    this.showViewPhotoDialog = true;
  }

  closeViewPhoto(): void {
    this.showViewPhotoDialog = false;
    this.viewPhotoUrl = null;
  }

  getPhotoUrl(photoUrl?: string | null): string {
    return this.api.getPhotoUrl(photoUrl || '') || '';
  }

  getVehicleIcon(vehicleType: string): string {
    return this.vehicleTypeIcons[vehicleType] || '🚗';
  }

  getExternalVehicleIcon(vehicleType: string): string {
    return this.externalVehicleTypeIcons[vehicleType] || '🚚';
  }

  getHouseLocation(v: Vehicle): string {
    const house = this.houses.find(h => h.house_id === v.house_id);
    const block = (house?.block_house ?? v.block_house ?? '-').toString().toUpperCase();
    const lot = (house?.lot ?? v.lot ?? '-').toString().toUpperCase();
    const apt = (house?.apartment ?? v.apartment ?? '').toString().trim();
    let result = `MZ:${block} LT:${lot}`;
    if (apt !== '') {
      result += ` DPTO:${apt.toUpperCase()}`;
    }
    return result;
  }

  saveEditVehicle(){
    if (!this.vehicleToEdit.house_id || !this.vehicleToEdit.type_vehicle) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }
    const t = this.vehicleToEdit.type_vehicle;
    if (vehicleTypeRequiresLicensePlate(t)) {
      if (!isValidPeruvianLicensePlate(this.vehicleToEdit.license_plate)) {
        this.toastr.error(PERUVIAN_LICENSE_PLATE_ERROR);
        return;
      }
    } else if (!(this.vehicleToEdit.photo_url ?? '').toString().trim()) {
      this.toastr.error('Para bicicleta y moto eléctrica debe tener foto del vehículo.');
      return;
    }
    const payloadEdit = { ...this.vehicleToEdit } as Vehicle;
    if (vehicleTypeRequiresLicensePlate(t)) {
      payloadEdit.license_plate = normalizePeruvianLicensePlate(payloadEdit.license_plate);
    } else {
      (payloadEdit as any).license_plate = null;
    }
    this.entranceService.updateVehicle(payloadEdit).subscribe({
      next:(resUpdate:any)=>{
        if(resUpdate.success){
          this.toastr.success(resUpdate.message);
          this.handleSuccess();
        }
        else{
          console.log(resUpdate.message);
          this.toastr.error('Error al actualizar el vehículo');
        }
      },
      error:(err)=>{
        console.log(err);
        this.toastr.error('Error al actualizar el vehículo')
      },
    })
  }

  saveNewVehicle(): void {
    if (!this.vehicleToAdd.house_id || !this.vehicleToAdd.type_vehicle) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }
    const tv = this.vehicleToAdd.type_vehicle;
    if (vehicleTypeRequiresLicensePlate(tv)) {
      if (!isValidPeruvianLicensePlate(this.vehicleToAdd.license_plate)) {
        this.toastr.error(PERUVIAN_LICENSE_PLATE_ERROR);
        return;
      }
    } else if (!(this.vehicleToAdd.photo_url ?? '').toString().trim()) {
      this.toastr.error('Para bicicleta y moto eléctrica debe subir una foto del vehículo.');
      return;
    }
    this.vehicleToAdd.status_system='ACTIVO'
    if (!this.vehicleToAdd.status_validated){
      this.vehicleToAdd.status_validated='PERMITIDO'
    }
    const payloadNew = { ...this.vehicleToAdd } as Vehicle;
    if (vehicleTypeRequiresLicensePlate(tv)) {
      payloadNew.license_plate = normalizePeruvianLicensePlate(payloadNew.license_plate);
    } else {
      (payloadNew as any).license_plate = null;
    }
    this.entranceService.addVehicle(payloadNew).subscribe({
      next:(res:any)=>{
        if(res.success){
          this.toastr.success(res.message);
          this.handleSuccess();
        } else {
          console.log(res.message);
          this.toastr.error('Error al guardar el vehículo');
        }
      },
      error:(err)=>{
        console.error(err);
        this.toastr.error('Error al guardar el vehículo')
      }
    });
  }
  
  //VEHÍCULOS EXTERNOS
  newExternalVehicle(){
    this.externalDurationMinutes = null;
    this.externalStaffHouseId = 0;
    this.externalVehicleToAdd = new ExternalVehicle('','','','','DELIVERY','PERMITIDO','','ACTIVO');
    document.getElementById('vehicles-new-external-vehicle-button')?.click();
  }

  lookupExternalVisitOnIdentifierBlur(forEdit = false): void {
    const target = forEdit ? this.externalVehicleToEdit : this.externalVehicleToAdd;
    const query = buildExternalVisitLookupQuery(target);
    if (!query) {
      return;
    }
    this.entranceService.lookupExternalVisit(query).subscribe({
      next: (res: any) => {
        const body = res?.data ?? res;
        if (!body?.found || !body?.profile) {
          return;
        }
        const p = body.profile;
        const hadPlate = !!query.plate;
        const hadDoc = !!query.doc;
        if (p.temp_visit_name) target.temp_visit_name = p.temp_visit_name;
        if (p.temp_visit_company) target.temp_visit_company = p.temp_visit_company;
        if (p.temp_visit_cel) target.temp_visit_cel = p.temp_visit_cel;
        if (p.temp_visit_type) target.temp_visit_type = p.temp_visit_type;
        if (p.temp_visit_plate && !hadPlate) target.temp_visit_plate = p.temp_visit_plate;
        if (p.temp_visit_doc && !hadDoc) target.temp_visit_doc = p.temp_visit_doc;
        if (p.photo_url || p.photo_urls) {
          target.photo_url = p.photo_url;
          target.photo_urls = p.photo_urls;
          syncExternalVisitPhotoFields(target);
        }
        if (forEdit && p.operator_notes) target.operator_notes = p.operator_notes;
        this.toastr.info('Datos reutilizados del registro global');
      },
      error: () => {
        /* incompleto / sin coincidencia: no ensuciar consola ni toast */
      },
    });
  }

  lookupExternalVisitReniec(mode: 'add' | 'edit' = 'add'): void {
    const target = mode === 'edit' ? this.externalVehicleToEdit : this.externalVehicleToAdd;
    const type = target.temp_visit_doc_type || 'DNI';
    const doc = normalizeIdentityDocument(type, target.temp_visit_doc || '');
    target.temp_visit_doc = doc;
    if (!canLookupReniec(type, doc)) {
      this.toastr.warning('RENIEC solo aplica a DNI de 8 dígitos.');
      return;
    }
    if (this.lookingUpExternalReniec) {
      return;
    }
    this.lookingUpExternalReniec = true;
    this.usersService.getUserFromReniec(doc).subscribe({
      next: (res: any) => {
        this.lookingUpExternalReniec = false;
        if (res?.success && res?.data) {
          const d = res.data;
          const fullName = [d.nombres, d.apellido_paterno, d.apellido_materno]
            .map((p: unknown) => String(p ?? '').trim())
            .filter(Boolean)
            .join(' ');
          if (fullName) {
            target.temp_visit_name = fullName;
          }
          this.toastr.success('Datos obtenidos desde RENIEC');
          return;
        }
        this.toastr.warning(res?.error || 'No se encontró el DNI en RENIEC.');
      },
      error: (err) => {
        this.lookingUpExternalReniec = false;
        this.toastr.error(err?.error?.error || err?.message || 'Error consultando RENIEC.');
      },
    });
  }

  editExternalVehicle(externalVehicle: ExternalVehicle) {
    this.externalVehicleToEdit = { ...externalVehicle } as ExternalVehicle;
    syncExternalVisitPhotoFields(this.externalVehicleToEdit);
    const tid = (externalVehicle as any).temp_visit_id ?? (externalVehicle as any).id;
    if (tid) {
      (this.externalVehicleToEdit as any).id = tid;
    }
    document.getElementById('vehicles-edit-external-vehicle-button')?.click();
  }

  saveEditExternalVehicle(){
    // Validar campos obligatorios
    if (!this.externalVehicleToEdit.temp_visit_name?.trim() || !this.normalizeExternalIdentity(this.externalVehicleToEdit)) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }
  
    this.entranceService.updateExternalVehicle(this.externalVehicleToEdit).subscribe({
      next: (resUpdateExternalVehicle: any) => {
        if (resUpdateExternalVehicle.success) {
          this.toastr.success(resUpdateExternalVehicle.message);
          this.handleSuccess();
        } else {
          console.log(resUpdateExternalVehicle.message);
          this.toastr.error('Error al actualizar la visita externa');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al actualizar la visita externa');
      },
    });
  }
  
  saveNewExternalVehicle(): void {
    // Validar campos obligatorios
    if (!this.externalVehicleToAdd.temp_visit_name?.trim() || !this.normalizeExternalIdentity(this.externalVehicleToAdd)) {
      this.toastr.error('Los campos obligatorios no pueden estar vacíos');
      this.clean();
      return;
    }
  
    this.externalVehicleToAdd.status_system = 'ACTIVO';

    if (!this.externalVehicleToAdd.status_validated) {
      this.externalVehicleToAdd.status_validated = 'PERMITIDO';
    }

    const hasHouse = !!this.externalStaffHouseId;
    const hasDuration = this.externalDurationMinutes != null && this.externalDurationMinutes > 0;
    if (hasHouse !== hasDuration) {
      this.toastr.error('Para autorizar el ingreso complete casa destino y duración, o deje ambos vacíos (solo padrón).');
      return;
    }

    const payload: ExternalVehicle = {
      ...this.externalVehicleToAdd,
    } as ExternalVehicle;

    if (hasHouse && hasDuration) {
      (payload as any).house_id = this.externalStaffHouseId;
      (payload as any).duration_minutes = this.externalDurationMinutes;
    }

    this.entranceService.addExternalVehicle(payload).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message);
          this.handleSuccess();
        } else {
          console.log(res.message);
          this.toastr.error('Error al guardar la visita externa');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al guardar la visita externa');
      },
    });
  }

  getExternalAssignments(ev: ExternalVehicle): ExternalVisitCatalogAssignment[] {
    return Array.isArray(ev.assignments) ? ev.assignments : [];
  }

  countActiveExternalAssignments(ev: ExternalVehicle): number {
    return this.getExternalAssignments(ev).filter((a) => a.is_active).length;
  }

  formatExternalAssignmentUntil(a: ExternalVisitCatalogAssignment): string {
    if (!a.valid_until) {
      return '—';
    }
    const d = new Date(a.valid_until);
    if (Number.isNaN(d.getTime())) {
      return String(a.valid_until);
    }
    return d.toLocaleString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  formatExternalMinutesRemaining(a: ExternalVisitCatalogAssignment): string {
    if (!a.is_active || a.minutes_remaining == null) {
      return a.status === 'CANCELADA' ? 'Cancelada' : 'Vencida';
    }
    const m = a.minutes_remaining;
    if (m < 60) {
      return `${m} min`;
    }
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${h} h ${rem} min` : `${h} h`;
  }

  private normalizeExternalIdentity(target: ExternalVehicle): boolean {
    const plateRaw = (target.temp_visit_plate || '').trim();
    const doc = (target.temp_visit_doc || '').trim();
    if (!plateRaw && !doc) {
      this.toastr.error('Indique placa o documento del conductor');
      return false;
    }
    if (plateRaw) {
      if (!isValidPeruvianLicensePlate(plateRaw)) {
        this.toastr.error(PERUVIAN_LICENSE_PLATE_ERROR);
        return false;
      }
      target.temp_visit_plate = normalizePeruvianLicensePlate(plateRaw);
    } else {
      target.temp_visit_plate = '';
    }
    if (doc) {
      const type = target.temp_visit_doc_type || 'DNI';
      if (!isValidIdentityDocument(type, doc)) {
        this.toastr.error(identityDocumentError(type));
        return false;
      }
      target.temp_visit_doc = normalizeIdentityDocument(type, doc);
    } else {
      target.temp_visit_doc = '';
    }
    return true;
  }
  

  private handleSuccess() {
    this.clean();
    this.entranceService.getAllVehicles().subscribe((res: any) => {
      this.vehicles = Array.isArray(res) ? res : (res?.data ?? []);
    });
    this.reloadExternalVehicles();
  }
  
  public clean(){
    this.vehicleToAdd = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
    this.vehicleToEdit = new Vehicle('', 'AUTOMOVIL', 0, 'PERMITIDO', '', '', 'PROPIETARIO', '', '', '');
    this.externalVehicleToAdd = new ExternalVehicle('','','','','','','','',);
    this.externalVehicleToEdit = new ExternalVehicle('','','','','','','','',);
    this.externalStaffHouseId = 0;
    this.externalDurationMinutes = null;
  }
 
  isRegistroActivo(value: string | null | undefined): boolean {
    return checkRegistroActivo(value);
  }

  onRegistroToggleModel(target: { status_system?: string }, active: boolean): void {
    target.status_system = active ? 'ACTIVO' : 'INACTIVO';
  }

  toggleVehicleRegistro(vehicle: Vehicle): void {
    if (!this.canManageVehiclesCrud) return;
    const prev = vehicle.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    vehicle.status_system = next;
    this.entranceService.updateVehicle(vehicle).subscribe({
      next: (res: any) => {
        if (res?.success !== false) {
          this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`);
        } else {
          vehicle.status_system = prev;
          this.toastr.error('Error al actualizar el estado del registro');
        }
      },
      error: () => {
        vehicle.status_system = prev;
        this.toastr.error('Error al actualizar el estado del registro');
      }
    });
  }

  toggleExternalVehicleRegistro(ev: ExternalVehicle): void {
    if (!this.canEditExternalVisits) return;
    const prev = ev.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    ev.status_system = next;
    this.entranceService.updateExternalVehicle(ev).subscribe({
      next: (res: any) => {
        if (res?.success !== false) {
          this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`);
        } else {
          ev.status_system = prev;
          this.toastr.error('Error al actualizar el estado del registro');
        }
      },
      error: () => {
        ev.status_system = prev;
        this.toastr.error('Error al actualizar el estado del registro');
      }
    });
  }

}


