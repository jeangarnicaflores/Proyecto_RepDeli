import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Constants from "expo-constants";

const resolveApiBaseUrl = () => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoClient?.hostUri ||
    Constants.manifest?.debuggerHost;

  const inferredHost = hostUri ? hostUri.split(":")[0] : null;

  if (inferredHost) {
    return `http://${inferredHost}:3001/api/v1`;
  }

  if (Platform.OS === "android") {
    return "http://10.0.2.2:3001/api/v1";
  }

  return "http://localhost:3001/api/v1";
};

const API_BASE_URL = resolveApiBaseUrl();

const callApi = async ({ endpoint, method = "POST", body, token }) => {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch (_error) {
    payload = null;
  }

  if (!response.ok) {
    const code = payload?.error?.code || "UNKNOWN_ERROR";
    const message = payload?.error?.message || "Error de conexion con API.";
    throw new Error(`${code}: ${message}`);
  }

  return payload?.data || payload;
};

const TextField = ({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  keyboardType = "default",
}) => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput
      style={styles.input}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#6f8798"
      secureTextEntry={secureTextEntry}
      keyboardType={keyboardType}
      autoCapitalize="none"
    />
  </View>
);

const UserSelector = ({ value, onSelect }) => {
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>Usuario</Text>
      <Pressable style={styles.selector} onPress={() => setOpen((prev) => !prev)}>
        <Text style={styles.selectorText}>{value}</Text>
        <Text style={styles.selectorHint}>Tocar para elegir</Text>
      </Pressable>

      {open ? (
        <View style={styles.optionRow}>
          <Pressable
            style={[styles.optionButton, value === "CLIENTE" && styles.optionButtonActive]}
            onPress={() => {
              onSelect("CLIENTE");
              setOpen(false);
            }}
          >
            <Text
              style={[styles.optionButtonText, value === "CLIENTE" && styles.optionButtonTextActive]}
            >
              CLIENTE
            </Text>
          </Pressable>

          <Pressable
            style={[styles.optionButton, value === "REPARTIDOR" && styles.optionButtonActive]}
            onPress={() => {
              onSelect("REPARTIDOR");
              setOpen(false);
            }}
          >
            <Text
              style={[
                styles.optionButtonText,
                value === "REPARTIDOR" && styles.optionButtonTextActive,
              ]}
            >
              REPARTIDOR
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};

const HomeScreen = ({ onGoLogin, onGoRegister }) => {
  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(28)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, {
        toValue: 1,
        duration: 800,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(slideUp, {
        toValue: 0,
        duration: 850,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 1700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1200,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [fadeIn, floatAnim, pulseAnim, slideUp]);

  const translateY = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -12],
  });

  const pulseScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });

  const pulseOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.2, 0.45],
  });

  return (
    <Animated.View
      style={[
        styles.content,
        {
          opacity: fadeIn,
          transform: [{ translateY: slideUp }],
        },
      ]}
    >
      <Text style={styles.brand}>RepDeli</Text>
      <Text style={styles.title}>Bienvenido a RepDeli</Text>
      <Text style={styles.subtitle}>Tu delivery rapido y confiable, en un solo lugar.</Text>

      <View style={styles.heroWrap}>
        <Animated.View
          style={[
            styles.pulseRing,
            {
              opacity: pulseOpacity,
              transform: [{ scale: pulseScale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.heroCard,
            {
              transform: [{ translateY }],
            },
          ]}
        >
          <Text style={styles.heroIcon}>{"\uD83D\uDE9A"}</Text>
          <Text style={styles.heroText}>Entrega en movimiento</Text>
        </Animated.View>
      </View>

      <Pressable style={styles.primaryButton} onPress={onGoLogin}>
        <Text style={styles.primaryButtonText}>Iniciar sesion</Text>
      </Pressable>

      <Pressable style={styles.secondaryButton} onPress={onGoRegister}>
        <Text style={styles.secondaryButtonText}>Registrarse</Text>
      </Pressable>
    </Animated.View>
  );
};

const RegisterScreen = ({ onBack, onRegistered }) => {
  const [name, setName] = useState("Jean");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [userType, setUserType] = useState("CLIENTE");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const canSubmit = useMemo(
    () => Boolean(email.trim() && password.trim() && confirmPassword.trim() && !saving),
    [confirmPassword, email, password, saving]
  );

  const onSubmit = async () => {
    if (!canSubmit) return;

    setSaving(true);
    try {
      const data = await callApi({
        endpoint: "/auth/register/email",
        body: {
          name,
          email,
          phone: phone.trim() ? phone.trim() : null,
          role: userType,
          password,
          confirmPassword,
          acceptTerms: true,
          termsVersion: "v1",
        },
      });

      const devToken = data?.debug?.verificationToken;
      if (devToken) {
        await callApi({
          endpoint: "/auth/register/verify-email",
          body: { token: devToken },
        });
      }

      Alert.alert("Registro completo", "Cuenta creada correctamente. Ya puedes iniciar sesion.");
      onRegistered(email);
    } catch (error) {
      Alert.alert("Error en registro", error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <Text style={styles.formTitle}>Crear cuenta</Text>
      <Text style={styles.formSubtitle}>Completa tus datos para registrarte en RepDeli.</Text>

      <TextField label="Nombre" value={name} onChangeText={setName} placeholder="Tu nombre" />
      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        placeholder="correo@dominio.com"
        keyboardType="email-address"
      />
      <TextField
        label="Telefono (opcional)"
        value={phone}
        onChangeText={setPhone}
        placeholder="+569..."
        keyboardType="phone-pad"
      />
      <UserSelector value={userType} onSelect={setUserType} />
      <TextField
        label="Contrasena"
        value={password}
        onChangeText={setPassword}
        placeholder="********"
        secureTextEntry
      />
      <TextField
        label="Confirmar contrasena"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="********"
        secureTextEntry
      />

      <Pressable
        onPress={onSubmit}
        disabled={!canSubmit}
        style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
      >
        {saving ? <ActivityIndicator color="#0b1f29" /> : <Text style={styles.primaryButtonText}>Registrar</Text>}
      </Pressable>

      <Pressable onPress={onBack} style={styles.linkButton}>
        <Text style={styles.linkText}>Volver al inicio</Text>
      </Pressable>
    </ScrollView>
  );
};

const LoginScreen = ({ onBack, onLoggedIn, initialEmail = "" }) => {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const canSubmit = useMemo(
    () => Boolean(email.trim() && password.trim() && !loading),
    [email, loading, password]
  );

  const onSubmit = async () => {
    if (!canSubmit) return;

    setLoading(true);
    try {
      const data = await callApi({
        endpoint: "/auth/login",
        body: { email, password },
      });

      onLoggedIn({
        accessToken: data.accessToken,
        user: data.user,
      });
    } catch (error) {
      Alert.alert("Error al iniciar sesion", error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <Text style={styles.formTitle}>Iniciar sesion</Text>
      <Text style={styles.formSubtitle}>Ingresa con tu cuenta de RepDeli.</Text>

      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        placeholder="correo@dominio.com"
        keyboardType="email-address"
      />
      <TextField
        label="Contrasena"
        value={password}
        onChangeText={setPassword}
        placeholder="********"
        secureTextEntry
      />

      <Pressable
        onPress={onSubmit}
        disabled={!canSubmit}
        style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
      >
        {loading ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Entrar</Text>
        )}
      </Pressable>

      <Pressable onPress={onBack} style={styles.linkButton}>
        <Text style={styles.linkText}>Volver al inicio</Text>
      </Pressable>
    </ScrollView>
  );
};

const DashboardScreen = ({ session, onLogout }) => (
  <View style={styles.formContainer}>
    <Text style={styles.formTitle}>Sesion activa</Text>
    <Text style={styles.formSubtitle}>Conectado correctamente con la API.</Text>

    <View style={styles.userCard}>
      <Text style={styles.userLabel}>Nombre</Text>
      <Text style={styles.userValue}>{session?.user?.name || "-"}</Text>

      <Text style={styles.userLabel}>Correo</Text>
      <Text style={styles.userValue}>{session?.user?.email || "-"}</Text>

      <Text style={styles.userLabel}>Usuario</Text>
      <Text style={styles.userValue}>{session?.user?.role || "-"}</Text>
    </View>

    <Pressable style={styles.primaryButton} onPress={onLogout}>
      <Text style={styles.primaryButtonText}>Cerrar sesion</Text>
    </Pressable>
  </View>
);

export default function App() {
  const [screen, setScreen] = useState("home");
  const [session, setSession] = useState(null);
  const [prefillEmail, setPrefillEmail] = useState("");

  const goLogin = () => setScreen("login");
  const goRegister = () => setScreen("register");
  const goHome = () => setScreen("home");

  const onRegistered = (email) => {
    setPrefillEmail(email || "");
    setScreen("login");
  };

  const onLoggedIn = (nextSession) => {
    setSession(nextSession);
    setScreen("dashboard");
  };

  const onLogout = async () => {
    try {
      await callApi({
        endpoint: "/auth/logout",
        body: {},
        token: session?.accessToken,
      });
    } catch (_error) {
      // logout must finish locally even if API fails
    } finally {
      setSession(null);
      setPrefillEmail("");
      setScreen("home");
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.backgroundTop} />
      <View style={styles.backgroundBottom} />

      {screen === "home" ? <HomeScreen onGoLogin={goLogin} onGoRegister={goRegister} /> : null}
      {screen === "register" ? <RegisterScreen onBack={goHome} onRegistered={onRegistered} /> : null}
      {screen === "login" ? (
        <LoginScreen onBack={goHome} onLoggedIn={onLoggedIn} initialEmail={prefillEmail} />
      ) : null}
      {screen === "dashboard" ? <DashboardScreen session={session} onLogout={onLogout} /> : null}

      <Text style={styles.apiHint}>API: {API_BASE_URL}</Text>
      <StatusBar style="light" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#0d1f2b",
  },
  backgroundTop: {
    position: "absolute",
    top: -110,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 200,
    backgroundColor: "#1f6f8b",
    opacity: 0.35,
  },
  backgroundBottom: {
    position: "absolute",
    bottom: -140,
    left: -100,
    width: 330,
    height: 330,
    borderRadius: 220,
    backgroundColor: "#99c24d",
    opacity: 0.18,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 34,
    justifyContent: "center",
  },
  brand: {
    color: "#9fe3d8",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 1.2,
    textTransform: "uppercase",
    marginBottom: 12,
  },
  title: {
    color: "#f9fbfd",
    fontSize: 36,
    fontWeight: "800",
    lineHeight: 42,
  },
  subtitle: {
    marginTop: 12,
    color: "#c5d4df",
    fontSize: 16,
    lineHeight: 24,
    maxWidth: 330,
  },
  heroWrap: {
    marginTop: 30,
    marginBottom: 34,
    alignItems: "center",
    justifyContent: "center",
    height: 190,
  },
  pulseRing: {
    position: "absolute",
    width: 186,
    height: 186,
    borderRadius: 93,
    backgroundColor: "#2f9e9a",
  },
  heroCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 22,
    paddingVertical: 24,
    paddingHorizontal: 20,
    backgroundColor: "#152d3e",
    borderWidth: 1,
    borderColor: "#2f9e9a",
    alignItems: "center",
    shadowColor: "#061118",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 8,
  },
  heroIcon: {
    fontSize: 44,
    marginBottom: 8,
  },
  heroText: {
    color: "#dff5f2",
    fontSize: 16,
    fontWeight: "600",
  },
  formContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 34,
    justifyContent: "center",
  },
  formTitle: {
    color: "#f9fbfd",
    fontSize: 32,
    fontWeight: "800",
    lineHeight: 38,
  },
  formSubtitle: {
    marginTop: 10,
    marginBottom: 20,
    color: "#c5d4df",
    fontSize: 15,
    lineHeight: 22,
  },
  field: {
    marginBottom: 10,
  },
  label: {
    color: "#cde2ec",
    fontWeight: "700",
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    color: "#f9fbfd",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  selector: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  selectorText: {
    color: "#f9fbfd",
    fontWeight: "700",
  },
  selectorHint: {
    color: "#8cb0c3",
    marginTop: 2,
    fontSize: 12,
  },
  optionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  optionButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#143042",
  },
  optionButtonActive: {
    borderColor: "#20b2aa",
    backgroundColor: "#0f3f4f",
  },
  optionButtonText: {
    color: "#cde2ec",
    fontWeight: "700",
  },
  optionButtonTextActive: {
    color: "#90fff9",
  },
  primaryButton: {
    backgroundColor: "#20b2aa",
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 8,
    marginBottom: 12,
  },
  primaryButtonText: {
    color: "#0b1f29",
    fontSize: 17,
    fontWeight: "800",
  },
  secondaryButton: {
    borderWidth: 1.5,
    borderColor: "#9fe3d8",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: "#e7f7f4",
    fontSize: 16,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  linkButton: {
    alignItems: "center",
  },
  linkText: {
    color: "#9fe3d8",
    fontWeight: "700",
  },
  userCard: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    borderRadius: 14,
    padding: 14,
    gap: 5,
    marginBottom: 16,
  },
  userLabel: {
    color: "#8cb0c3",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  userValue: {
    color: "#f9fbfd",
    fontSize: 16,
    marginBottom: 8,
  },
  apiHint: {
    position: "absolute",
    bottom: 8,
    left: 12,
    right: 12,
    textAlign: "center",
    color: "#7d9ab0",
    fontSize: 11,
  },
});
