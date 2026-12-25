import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AuthService } from '../../../../core/services/auth.service';
import { ChangePassword } from './change-password';

describe('ChangePassword', () => {
  let component: ChangePassword;
  let fixture: ComponentFixture<ChangePassword>;
  let auth: { changePassword: ReturnType<typeof vi.fn>; logout: ReturnType<typeof vi.fn> };
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    auth = {
      changePassword: vi.fn(() => of({ success: true, message: 'OK' })),
      logout: vi.fn(() => of(undefined)),
    };
    await TestBed.configureTestingModule({
      imports: [ChangePassword],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    }).compileComponents();

    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ChangePassword);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('uses the sign-in page layout', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.login-page .login-card')).not.toBeNull();
    expect(el.querySelector('app-auth-showcase')).not.toBeNull();
  });

  it('after a successful change, signs out and sends the user to sign in again', () => {
    component.passwordForm.setValue({
      currentPassword: 'Temp#Pass1',
      newPassword: 'New#Pass12',
      confirmPassword: 'New#Pass12',
    });
    component.submit();

    expect(auth.changePassword).toHaveBeenCalled();
    expect(auth.logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/auth/login'], {
      queryParams: { password: 'changed' },
    });
  });

  it('does not send a weak or unconfirmed password', () => {
    component.passwordForm.setValue({
      currentPassword: 'Temp#Pass1',
      newPassword: 'weak',
      confirmPassword: 'weak',
    });
    component.submit();
    expect(auth.changePassword).not.toHaveBeenCalled();
  });
});
