import { AuthController } from './auth.controller';

describe('AuthController session cookies', () => {
  it('sets an HttpOnly session cookie after login', async () => {
    const session = { user: { id: '7' }, assignments: [], currentAssignment: null };
    const auth = { login: jest.fn().mockResolvedValue({ token: 'signed-token', session }) };
    const response = { cookie: jest.fn(), clearCookie: jest.fn() };
    const controller = new AuthController(auth as never);

    await expect(controller.login({ email: 'ana@example.com', password: 'Secret123' }, response as never)).resolves.toBe(session);

    expect(auth.login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'Secret123' });
    expect(response.cookie).toHaveBeenCalledWith('gi_session', 'signed-token', expect.objectContaining({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    }));
  });

  it('clears both the session and selected-event cookies on logout', () => {
    const response = { cookie: jest.fn(), clearCookie: jest.fn() };
    const controller = new AuthController({} as never);

    expect(controller.logout(response as never)).toEqual({ message: 'Sesión cerrada correctamente.' });
    expect(response.clearCookie).toHaveBeenCalledWith('gi_session', { path: '/' });
    expect(response.clearCookie).toHaveBeenCalledWith('gi_context', { path: '/' });
  });
});
