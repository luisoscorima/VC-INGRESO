import { AfterViewInit, Component, OnInit } from '@angular/core';
import * as XLSX from 'xlsx';
import { House } from '../house';
import { EntranceService } from '../entrance.service';
import { initFlowbite } from 'flowbite';
import { ToastrService } from 'ngx-toastr';
import { AuthService } from '../auth.service';
import { NavPermissionService } from '../nav-permission.service';
import { ExpandableRowId, isExpandableRowOpen, toggleExpandableRow } from '../shared/expandable-row';
import {
  LABEL_STATUS_SYSTEM,
  isRegistroActivo as checkRegistroActivo,
  toggleRegistroValue,
} from '../shared/entity-status';

@Component({
  selector: 'app-houses',
  templateUrl: './houses.component.html',
  styleUrls: ['./houses.component.css']
})
export class HousesComponent implements OnInit, AfterViewInit{

  houses: House[] = [];

  houseToAdd: House = new House('',0,null,'',0);
  houseToEdit: House = new House('',0,null,'',0);
  
  searchTerm: string = '';
  selectedBlock: string = '';
  selectedLot: string = '';
  /** '' = todas, 'yes' = con propietario, 'no' = sin propietario */
  selectedRegistered: '' | 'yes' | 'no' = '';
  currentPage: number = 1;
  pageSize: number = 10;
  pageSizeOptions: number[] = [10, 25, 50, 100];

  expandedRowId: ExpandableRowId = null;
  readonly tableColspan = 7;
  readonly labelStatusSystem = LABEL_STATUS_SYSTEM;

  constructor(
    private entranceService: EntranceService,
    private toastr: ToastrService,
    private auth: AuthService,
    private navPerm: NavPermissionService,
  ) {}

  get canManageHousesCrud(): boolean {
    return this.navPerm.canManage('houses');
  }

  ngOnInit(){

    this.entranceService.getAllHouses().subscribe((res: any) => {
      const list = Array.isArray(res) ? res : (res?.data ?? []);
      this.houses = list;
    });

  }

  ngAfterViewInit(){
    initFlowbite();
  }

  newHouse(){
    this.houseToAdd = new House('', 0, null, 'ACTIVO', 0);
    document.getElementById('new-house-button')?.click();
  }

  editHouse(house:House){
    this.houseToEdit = { ...house, status_system: house.status_system || 'ACTIVO' };
    document.getElementById('edit-house-button')?.click();
  }

  saveNewHouse() {
//CAMPOS OBLIGATORIOS
    if (!this.houseToAdd.block_house || !this.houseToAdd.lot) {
    this.toastr.error('Los campos obligatorios no pueden estar vacíos');
    return;
    }
//HASTA AQUÍ
    this.houseToAdd.status_system = this.houseToAdd.status_system || 'ACTIVO';
    this.entranceService.addHouse(this.houseToAdd).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message);
          this.handleSuccess();
        } else {
          this.toastr.error(res.message);
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al guardar la casa');
      }
    });
  }

  saveEditHouse() {
    //CAMPOS OBLIGATORIOS
    if (!this.houseToEdit.block_house || !this.houseToEdit.lot) {
    this.toastr.error('Los campos obligatorios no pueden estar vacíos');
    return;
    }
  //HASTA AQUÍ
    this.entranceService.updateHouse(this.houseToEdit).subscribe({
      next: (res: any) => {
        if (res.success) {
          this.toastr.success(res.message);
          this.handleSuccess();
        } else {
          this.toastr.error(res.message);
        }
      },
      error: (err) => {
        console.error(err);
        this.toastr.error('Error al actualizar la casa');
      }
    });
  }
  

  private handleSuccess() {
    this.clean();
    this.entranceService.getAllHouses().subscribe((res: any) => {
      const list = Array.isArray(res) ? res : (res?.data ?? []);
      this.houses = list;
    });
  }

  /** Coherente con API (0/1, boolean o undefined). */
  isOwnerRegistered(h: House): boolean {
    const v = h.owner_registered as unknown;
    return v === true || v === 1 || v === '1';
  }

  get filteredRegisteredCount(): number {
    return this.filteredHouses.filter(h => this.isOwnerRegistered(h)).length;
  }

  exportHousesExcel(): void {
    const rows = this.filteredHouses.map(h => ({
      Manzana: h.block_house,
      Lote: h.lot,
      Departamento: h.apartment ?? '',
      [LABEL_STATUS_SYSTEM]: (h.status_system || 'ACTIVO').toString().toUpperCase(),
      'Tipo vivienda': h.house_type ?? '',
      Registrada: this.isOwnerRegistered(h) ? 'Sí' : 'No',
    }));
    if (rows.length === 0) {
      this.toastr.warning('No hay viviendas para exportar con el filtro actual');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Viviendas');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace(/T/g, '').slice(0, 14);
    XLSX.writeFile(wb, `viviendas_${stamp}.xlsx`);
  }

  get filteredHouses(): House[] {
    const search = this.searchTerm.trim().toLowerCase();
    return this.houses.filter(h => {
      const matchesSearch = !search ||
        h.block_house.toString().toLowerCase().includes(search) ||
        h.lot.toString().toLowerCase().includes(search) ||
        (h.apartment && h.apartment.toLowerCase().includes(search));

      const matchesBlock = !this.selectedBlock || h.block_house.toString() === this.selectedBlock;
      const matchesLot = !this.selectedLot || h.lot.toString() === this.selectedLot;

      const reg = this.isOwnerRegistered(h);
      const matchesRegistered =
        !this.selectedRegistered ||
        (this.selectedRegistered === 'yes' && reg) ||
        (this.selectedRegistered === 'no' && !reg);

      return matchesSearch && matchesBlock && matchesLot && matchesRegistered;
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

  get housesTotalPages(): number {
    return Math.max(1, Math.ceil(this.filteredHouses.length / this.pageSize));
  }

  get paginatedHouses(): House[] {
    const safePage = Math.min(this.currentPage, this.housesTotalPages);
    if (safePage !== this.currentPage) {
      this.currentPage = safePage;
    }
    const start = (safePage - 1) * this.pageSize;
    return this.filteredHouses.slice(start, start + this.pageSize);
  }

  onPageSizeChange(): void {
    this.currentPage = 1;
    this.expandedRowId = null;
  }

  onRegisteredFilterChange(): void {
    this.currentPage = 1;
    this.expandedRowId = null;
  }

  previousPage(): void {
    if (this.currentPage > 1) {
      this.currentPage -= 1;
      this.expandedRowId = null;
    }
  }

  nextPage(): void {
    if (this.currentPage < this.housesTotalPages) {
      this.currentPage += 1;
      this.expandedRowId = null;
    }
  }

  getHouseRowId(h: House): string | number {
    return h.house_id ?? `${h.block_house}-${h.lot}-${h.apartment ?? ''}`;
  }

  isRowOpen(h: House): boolean {
    return isExpandableRowOpen(this.expandedRowId, this.getHouseRowId(h));
  }

  toggleRow(h: House): void {
    this.expandedRowId = toggleExpandableRow(this.expandedRowId, this.getHouseRowId(h));
  }

  clean(){
    this.houseToAdd = new House('',0,null,'',0);
    this.houseToEdit = new House('',0,null,'',0);
  }

  isRegistroActivo(value: string | null | undefined): boolean {
    return checkRegistroActivo(value);
  }

  onRegistroToggleModel(target: { status_system?: string }, active: boolean): void {
    target.status_system = active ? 'ACTIVO' : 'INACTIVO';
  }

  toggleHouseRegistro(h: House): void {
    if (!this.canManageHousesCrud) return;
    const prev = h.status_system || 'ACTIVO';
    const next = toggleRegistroValue(prev);
    h.status_system = next;
    this.entranceService.updateHouse(h).subscribe({
      next: (res: any) => {
        if (res?.success !== false) {
          this.toastr.success(`${LABEL_STATUS_SYSTEM}: ${next}`);
        } else {
          h.status_system = prev;
          this.toastr.error('Error al actualizar el estado del registro');
        }
      },
      error: () => {
        h.status_system = prev;
        this.toastr.error('Error al actualizar el estado del registro');
      }
    });
  }
}
