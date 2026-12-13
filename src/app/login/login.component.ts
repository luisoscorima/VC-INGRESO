import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleHelp, lucideEye, lucideEyeOff, lucideLock, lucideLogIn, lucideUser } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ModalBackdropDirective } from '../ui/modal-backdrop.directive';
import { User } from "../user"
import { ActivatedRoute, Router } from '@angular/router';
import { ToastService as ToastrService } from '../ui/toast.service';
import { animate, state, style, transition, trigger } from '@angular/animations';
import { UsersService } from '../users.service';
import { AuthService } from '../auth.service';

const REMEMBER_USERNAME_KEY = 'vc_remember_username';

@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.css'],
    animations: [
        trigger('detailExpand', [
            state('collapsed', style({ height: '0px', minHeight: '0', display: 'none' })),
            state('expanded', style({ height: '*' })),
            transition('expanded <=> collapsed', animate('225ms cubic-bezier(0.4, 0.0, 0.2, 1)')),
        ]),
    ],
    standalone: true,
    imports: [
        FormsModule,
        RouterLink,
        NgIcon,
        ModalBackdropDirective,
        ...HlmCardImports,
        ...HlmInputImports,
        ...HlmButtonImports,
        ...HlmLabelImports,
    ],
    providers: [
        provideIcons({ lucideUser, lucideLock, lucideEye, lucideEyeOff, lucideLogIn, lucideCircleHelp }),
    ],
})
export class LoginComponent implements OnInit {
 
  username_system='';
  password_system='';
  rememberUser = false;

  hide = true;
  isloading=false;
  /** Modal: cambiar contraseña temporal (primer acceso tras registro público) */
  showChangePasswordModal = false;
  newPassword = '';
  confirmPassword = '';
  changingPassword = false;
  tempCurrentPassword = '';

  //user: User = new User(null,null,null,null,null,null,null,null,null,null,null);
  user: User = new User('','','','','','','','','','','','','','',0,'','','','','','','','','','',0,'',0);

  /** Logo del cliente/sistema (antes SystemClient) */
  systemClient = { client_logo: '' as string };

  constructor(
    private usersService: UsersService,
    private route: ActivatedRoute,
    private router: Router,
    private toastr: ToastrService,
    private auth: AuthService,
  ) { }

  login(): void {
    if (this.isloading) return;
    this.username_system=this.username_system.trim();
    if (!this.username_system || !this.password_system) {
      this.toastr.warning('Ingresa un usuario y contraseña');
      return;
    }
    this.isloading = true;

    this.auth.login(this.username_system, this.password_system).subscribe({
      next: (user: User) => {
        this.user = user;
        if (this.user.role_system && this.user.role_system !== 'NINGUNO') {
          this.auth.setToken('user_id', String(this.user.user_id));
          this.auth.setToken('user_role', String(this.user.role_system));
          this.auth.setToken('userOnSes', JSON.stringify(this.user));

          if (this.user.force_password_change) {
            this.isloading = false;
            this.tempCurrentPassword = this.password_system;
            this.showChangePasswordModal = true;
            return;
          }

          this.proceedAfterLogin();
        } else {
          this.isloading = false;
          this.toastr.warning('El usuario no tiene permisos');
        }
      },
      error: (err) => {
        this.isloading = false;
        this.toastr.error(err?.message || 'Usuario y/o contraseña incorrecto(s)');
      }
    });
  }


  ngOnInit() {
    const remembered = localStorage.getItem(REMEMBER_USERNAME_KEY);
    if (remembered) {
      this.username_system = remembered;
      this.rememberUser = true;
    }
    this.route.queryParams.subscribe(q => {
      if (q['username']) this.username_system = q['username'];
    });
    const currentUser = this.auth.getUser();
    if (currentUser?.force_password_change) {
      // Evita sesión "a medias" tras recarga: sin password actual no puede completar el cambio.
      this.auth.clearAuthState();
      this.toastr.info('Debe iniciar sesión y cambiar la contraseña para continuar');
      return;
    }
    if (this.auth.isAuthenticated()) {
      this.router.navigateByUrl('/', { replaceUrl: true });
    }
  }

  proceedAfterLogin(): void {
    if (this.rememberUser && this.username_system) {
      localStorage.setItem(REMEMBER_USERNAME_KEY, this.username_system);
    } else {
      localStorage.removeItem(REMEMBER_USERNAME_KEY);
    }
    this.isloading = false;
    this.toastr.success('Inicio de sesión exitoso');
    this.router.navigateByUrl('/', { replaceUrl: true });
  }

  submitChangePassword(): void {
    if (!this.newPassword || this.newPassword.length < 6) {
      this.toastr.warning('La contraseña debe tener al menos 6 caracteres');
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.toastr.warning('Las contraseñas no coinciden');
      return;
    }
    const uid = this.user?.user_id ?? (this.user as any)?.user_id;
    if (!uid) {
      this.toastr.error('No se pudo identificar el usuario');
      return;
    }
    this.changingPassword = true;
    this.usersService.changeMyPassword(this.tempCurrentPassword || '', this.newPassword).subscribe({
      next: () => {
        this.changingPassword = false;
        this.showChangePasswordModal = false;
        this.newPassword = '';
        this.confirmPassword = '';
        this.tempCurrentPassword = '';
        this.auth.setForcePasswordChangeDone();
        this.toastr.success('Contraseña actualizada. Bienvenido.');
        this.proceedAfterLogin();
      },
      error: (error) => {
        this.changingPassword = false;
        this.toastr.error(error?.error?.message || 'No se pudo actualizar la contraseña');
      }
    });
  }

  cancelChangePassword(): void {
    this.showChangePasswordModal = false;
    this.newPassword = '';
    this.confirmPassword = '';
    this.tempCurrentPassword = '';
    this.auth.clearAuthState();
    this.toastr.info('Debe cambiar la contraseña para continuar');
    this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  onSubmit() {
  }





}





