import { Directive, ElementRef, HostListener, inject } from '@angular/core';

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const CONTAINER = 'form, app-form-sheet, [hlmCard], [role="dialog"]';
const watched = new WeakSet<Field>();

function messageFor(f: Field): string {
  const v = f.validity;
  if (v.valueMissing) return 'Este campo es obligatorio.';
  if (v.typeMismatch && f.type === 'email') return 'Ingrese un correo válido.';
  if (v.typeMismatch && f.type === 'url') return 'Ingrese un enlace válido (https://…).';
  if (v.patternMismatch) return f.title || 'Formato no válido.';
  return f.validationMessage || 'Valor no válido.';
}

/** Ancla del mensaje: el envoltorio inmediato `.relative` (icono/botón dentro del campo) o el propio campo. */
function anchor(f: Field): Element {
  const p = f.parentElement;
  return p?.classList.contains('relative') ? p : f;
}

function errorNode(f: Field): HTMLElement | null {
  const next = anchor(f).nextElementSibling;
  return next instanceof HTMLElement && next.classList.contains('field-error') ? next : null;
}

function setError(f: Field, msg: string | null): void {
  let node = errorNode(f);
  if (!msg) {
    f.removeAttribute('aria-invalid');
    node?.remove();
    return;
  }
  f.setAttribute('aria-invalid', 'true');
  if (!node) {
    node = document.createElement('p');
    node.className = 'field-error';
    node.setAttribute('role', 'alert');
    anchor(f).insertAdjacentElement('afterend', node);
  }
  node.textContent = msg;
}

function watch(f: Field): void {
  if (watched.has(f)) return;
  watched.add(f);
  const recheck = () => {
    if (f.hasAttribute('aria-invalid') && f.checkValidity()) setError(f, null);
  };
  f.addEventListener('input', recheck);
  f.addEventListener('change', recheck);
}

/**
 * En el botón «Guardar» de un formulario: marca los campos inválidos (required, email, pattern…)
 * con su mensaje debajo y lleva el foco al primero. No bloquea el click: la validación
 * del componente sigue decidiendo si se guarda.
 */
@Directive({ selector: '[vcValidate]', standalone: true })
export class ValidateFieldsDirective {
  private readonly el = inject(ElementRef<HTMLElement>);

  @HostListener('click')
  onClick(): void {
    const root = this.el.nativeElement.closest(CONTAINER);
    if (!root) return;
    // Tras el handler del componente: si guardó y cerró el formulario, no marcar nada.
    setTimeout(() => {
      if (root.isConnected) this.reveal(root);
    });
  }

  private reveal(root: Element): void {
    const fields = Array.from(root.querySelectorAll('input, select, textarea')) as Field[];
    let first: Field | null = null;
    for (const f of fields) {
      if (f.disabled || f.type === 'hidden' || f.type === 'file' || f.offsetParent === null) continue;
      const ok = f.checkValidity();
      setError(f, ok ? null : messageFor(f));
      if (!ok) {
        watch(f);
        first ??= f;
      }
    }
    if (first) {
      first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      first.focus({ preventScroll: true });
    }
  }
}
