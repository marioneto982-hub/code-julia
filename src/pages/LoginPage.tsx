import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Loader2, LogIn, Mail, KeyRound, ArrowLeft, UserPlus } from 'lucide-react';
import { toast } from 'sonner';

export default function LoginPage() {
  const { signIn, resetPassword, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as any)?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot' | 'signup'>('login');

  if (user) {
    navigate(from, { replace: true });
    return null;
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    const { error } = await signIn(email, password);
    setLoading(false);
    if (error) {
      toast.error('Erro ao entrar', { description: error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message });
    } else {
      toast.success('Bem-vindo ao RecuperaCRM');
      navigate(from, { replace: true });
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    const { error } = await resetPassword(email);
    setLoading(false);
    if (error) {
      toast.error('Erro', { description: error.message });
    } else {
      toast.success('E-mail enviado', { description: 'Verifique sua caixa de entrada para redefinir a senha.' });
      setMode('login');
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName || email } },
    });
    setLoading(false);
    if (error) {
      toast.error('Erro ao cadastrar', { description: error.message });
    } else if (data.user) {
      toast.success('Conta criada com sucesso! Entrando...');
      const { error: signInError } = await signIn(email, password);
      if (!signInError) navigate(from, { replace: true });
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4"
      style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, hsl(var(--color-base-300)) 1px, transparent 0)', backgroundSize: '24px 24px' }}>
      <div className="w-full max-w-[400px] space-y-8">
        {/* Logo */}
        <div className="text-center space-y-3">
          <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-[hsl(var(--color-accent-500))] to-[hsl(var(--color-accent-700))] flex items-center justify-center mx-auto shadow-md">
            <span className="text-white font-semibold text-lg">R</span>
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">RecuperaCRM</h1>
            <p className="text-sm text-muted-foreground">Sistema de Recuperação de Crédito</p>
          </div>
        </div>

        <Card className="shadow-md border">
          <CardContent className="p-8">
            <h2 className="text-base font-medium text-center mb-6">
              {mode === 'login' ? 'Entrar no sistema' : mode === 'signup' ? 'Criar conta' : 'Redefinir senha'}
            </h2>

            {mode === 'signup' ? (
              <form onSubmit={handleSignup} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-sm font-medium text-muted-foreground">Nome completo</Label>
                  <Input id="name" placeholder="Seu nome" value={fullName} onChange={(e) => setFullName(e.target.value)} className="h-9" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-email" className="text-sm font-medium text-muted-foreground">E-mail</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50" />
                    <Input id="signup-email" type="email" placeholder="seu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-10 h-9" required />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="signup-password" className="text-sm font-medium text-muted-foreground">Senha</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50" />
                    <Input id="signup-password" type="password" placeholder="Mínimo 6 caracteres" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-10 h-9" required minLength={6} />
                  </div>
                </div>
                <Button type="submit" className="w-full h-10 gap-2 font-medium" disabled={loading}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                  Criar conta
                </Button>
                <button type="button" onClick={() => setMode('login')} className="w-full text-sm text-muted-foreground hover:text-primary transition-colors text-center flex items-center justify-center gap-1 pt-1">
                  <ArrowLeft className="h-3 w-3" /> Já tenho uma conta
                </button>
              </form>
            ) : mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-sm font-medium text-muted-foreground">E-mail</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="seu@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-10 h-9"
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-sm font-medium text-muted-foreground">Senha</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50" />
                    <Input
                      id="password"
                      type="password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 h-9"
                      required
                      minLength={6}
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-10 gap-2 font-medium" disabled={loading}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                  Entrar
                </Button>
                <div className="flex flex-col items-center gap-1 pt-1">
                  <button type="button" onClick={() => setMode('forgot')} className="text-sm text-muted-foreground hover:text-primary transition-colors">
                    Esqueci minha senha
                  </button>
                  <button type="button" onClick={() => setMode('signup')} className="text-sm text-muted-foreground hover:text-primary transition-colors font-medium">
                    Criar uma conta
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Informe seu e-mail cadastrado para receber o link de redefinição.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="reset-email" className="text-sm font-medium text-muted-foreground">E-mail</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50" />
                    <Input
                      id="reset-email"
                      type="email"
                      placeholder="seu@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-10 h-9"
                      required
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-10 gap-2 font-medium" disabled={loading}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                  Enviar link
                </Button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="w-full text-sm text-muted-foreground hover:text-primary transition-colors text-center flex items-center justify-center gap-1 pt-1"
                >
                  <ArrowLeft className="h-3 w-3" /> Voltar ao login
                </button>
              </form>
            )}
          </CardContent>
        </Card>

        <p className="text-2xs text-muted-foreground text-center">
          Acesso somente por convite. Contate o administrador.
        </p>
      </div>
    </div>
  );
}
