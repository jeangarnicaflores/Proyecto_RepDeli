import * as ImagePicker from "expo-image-picker";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Image,
  Platform,
  Animated,
  Easing,
  ActivityIndicator,
} from "react-native";
import Constants from "expo-constants";

const API_PORT = process.env.EXPO_PUBLIC_API_PORT || "3001";
const API_TIMEOUT_MS = Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS || 6000);
const IS_EXPO_GO = Constants.appOwnership === "expo";

const getNotificationsModule = () => {
  if (IS_EXPO_GO) {
    return null;
  }

  try {
    return require("expo-notifications");
  } catch (_error) {
    return null;
  }
};

const resolveApiBaseUrl = () => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoClient?.hostUri ||
    Constants.manifest?.debuggerHost;

  const inferredHost = hostUri ? hostUri.split(":")[0] : null;

  if (inferredHost) {
    return `http://${inferredHost}:${API_PORT}/api/v1`;
  }

  if (Platform.OS === "android") {
    return `http://10.0.2.2:${API_PORT}/api/v1`;
  }

  return `http://localhost:${API_PORT}/api/v1`;
};

const API_BASE_URL = resolveApiBaseUrl();

const fetchWithTimeout = async (url, options, timeoutMs = API_TIMEOUT_MS) => {
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;

  let timeoutId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      if (controller) {
        controller.abort();
      }

      const timeoutError = new Error("REQUEST_TIMEOUT");
      timeoutError.code = "REQUEST_TIMEOUT";
      reject(timeoutError);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      fetch(
        url,
        controller ? { ...options, signal: controller.signal } : options,
      ),
      timeoutPromise,
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
};

const callApi = async ({ endpoint, method = "POST", body, token }) => {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response = null;

  try {
    response = await fetchWithTimeout(`${API_BASE_URL}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (
      error?.code === "REQUEST_TIMEOUT" ||
      error?.message === "REQUEST_TIMEOUT" ||
      error?.name === "AbortError"
    ) {
      throw new Error(
        `NETWORK_TIMEOUT: La API no respondio en ${
          API_TIMEOUT_MS / 1000
        } segundos.`,
      );
    }

    throw new Error(
      `NETWORK_ERROR: No se pudo conectar con la API en ${API_BASE_URL}.`,
    );
  }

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

const OptionButton = ({ label, active, onPress }) => (
  <Pressable
    style={[styles.optionButton, active && styles.optionButtonActive]}
    onPress={onPress}
  >
    <Text
      style={[styles.optionButtonText, active && styles.optionButtonTextActive]}
    >
      {label}
    </Text>
  </Pressable>
);

const UserSelector = ({ value, onSelect }) => {
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>Usuario</Text>
      <Pressable
        style={styles.selector}
        onPress={() => setOpen((prev) => !prev)}
      >
        <Text style={styles.selectorText}>{value}</Text>
        <Text style={styles.selectorHint}>Tocar para elegir</Text>
      </Pressable>

      {open ? (
        <View style={styles.optionRow}>
          <OptionButton
            label="CLIENTE"
            active={value === "CLIENTE"}
            onPress={() => {
              onSelect("CLIENTE");
              setOpen(false);
            }}
          />
          <OptionButton
            label="REPARTIDOR"
            active={value === "REPARTIDOR"}
            onPress={() => {
              onSelect("REPARTIDOR");
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
};

const HomeScreen = ({ onGoLogin, onGoRegister }) => {
  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(28)).current;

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
  }, [fadeIn, slideUp]);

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
      <Text style={styles.subtitle}>
        Tu delivery rapido y confiable, en un solo lugar.
      </Text>

      <View style={styles.heroCard}>
        <Text style={styles.heroTruck}>{"\uD83D\uDE9A"}</Text>
        <Text style={styles.heroText}>Entrega en movimiento</Text>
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
    () =>
      Boolean(
        email.trim() && password.trim() && confirmPassword.trim() && !saving,
      ),
    [confirmPassword, email, password, saving],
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

      Alert.alert(
        "Registro completo",
        "Cuenta creada correctamente. Ya puedes iniciar sesion.",
      );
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
      <Text style={styles.formSubtitle}>
        Completa tus datos para registrarte en RepDeli.
      </Text>

      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        placeholder="Tu nombre"
      />
      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        placeholder="correo@dominio.com"
        keyboardType="email-address"
      />
      <TextField
        label="Telefono"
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
        {saving ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Registrar</Text>
        )}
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
    [email, loading, password],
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

const DashboardScreen = ({
  session,
  onLogout,
  onGoChangePassword,
  onGoProfile,
  onGoPreferences,
}) => (
  <ScrollView contentContainerStyle={styles.formContainer}>
    <Text style={styles.formTitle}>Sesion activa</Text>
    <Text style={styles.formSubtitle}>Conectado correctamente con la API.</Text>

    <View style={styles.userCard}>
      {session?.user?.photoUrl ? (
        <Image
          source={{ uri: session.user.photoUrl }}
          style={styles.profileImage}
        />
      ) : null}

      <Text style={styles.userLabel}>Nombre</Text>
      <Text style={styles.userValue}>{session?.user?.name || "-"}</Text>

      <Text style={styles.userLabel}>Correo</Text>
      <Text style={styles.userValue}>{session?.user?.email || "-"}</Text>

      <Text style={styles.userLabel}>Usuario</Text>
      <Text style={styles.userValue}>{session?.user?.role || "-"}</Text>

      <Text style={styles.userLabel}>Alias</Text>
      <Text style={styles.userValue}>{session?.user?.alias || "-"}</Text>

      <Text style={styles.userLabel}>Idioma</Text>
      <Text style={styles.userValue}>{session?.user?.language || "-"}</Text>

      <Text style={styles.userLabel}>Tema</Text>
      <Text style={styles.userValue}>{session?.user?.theme || "-"}</Text>
    </View>

    <Pressable style={styles.primaryButton} onPress={onGoChangePassword}>
      <Text style={styles.primaryButtonText}>Cambiar contrasena</Text>
    </Pressable>

    <Pressable style={styles.primaryButton} onPress={onGoProfile}>
      <Text style={styles.primaryButtonText}>Configurar perfil</Text>
    </Pressable>

    <Pressable style={styles.primaryButton} onPress={onGoPreferences}>
      <Text style={styles.primaryButtonText}>Preferencias</Text>
    </Pressable>

    <Pressable style={styles.secondaryButton} onPress={onLogout}>
      <Text style={styles.secondaryButtonText}>Cerrar sesion</Text>
    </Pressable>
  </ScrollView>
);

const ChangePasswordScreen = ({ session, onBack }) => {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const canSubmit = Boolean(
    currentPassword.trim() && newPassword.trim() && !saving,
  );

  const onSubmit = async () => {
    if (!canSubmit) return;

    setSaving(true);

    try {
      await callApi({
        endpoint: "/auth/change-password",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          email: session?.user?.email,
          currentPassword,
          newPassword,
        },
      });

      Alert.alert("Correcto", "Contrasena actualizada correctamente.");
      onBack();
    } catch (error) {
      Alert.alert("Error", error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <Text style={styles.formTitle}>Cambiar contrasena</Text>
      <Text style={styles.formSubtitle}>
        Ingresa tu contrasena actual y la nueva.
      </Text>

      <TextField
        label="Contrasena actual"
        value={currentPassword}
        onChangeText={setCurrentPassword}
        placeholder="********"
        secureTextEntry
      />

      <TextField
        label="Nueva contrasena"
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="********"
        secureTextEntry
      />

      <Pressable
        onPress={onSubmit}
        disabled={!canSubmit}
        style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Guardar</Text>
        )}
      </Pressable>

      <Pressable onPress={onBack} style={styles.linkButton}>
        <Text style={styles.linkText}>Volver</Text>
      </Pressable>
    </ScrollView>
  );
};

const ProfileScreen = ({ session, onBack, onUpdateSession }) => {
  const [name, setName] = useState(session?.user?.name || "");
  const [alias, setAlias] = useState(session?.user?.alias || "");
  const [photoUrl, setPhotoUrl] = useState(session?.user?.photoUrl || "");
  const [email, setEmail] = useState(session?.user?.email || "");
  const [saving, setSaving] = useState(false);
  const pickImage = async () => {
    try {
      const permissionResult =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert(
          "Permiso requerido",
          "Debes permitir acceso a la galeria para seleccionar una foto.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setPhotoUrl(result.assets[0].uri);
      }
    } catch (error) {
      Alert.alert("Error", "No se pudo seleccionar la imagen.");
    }
  };

  const onSubmit = async () => {
    const cleanName = name.trim();
    const cleanAlias = alias.trim();
    const cleanEmail = email.trim();

    if (!cleanName || cleanName.length < 1 || cleanName.length > 80) {
      Alert.alert("Error", "El nombre debe tener entre 1 y 80 caracteres.");
      return;
    }

    if (cleanAlias && !/^[A-Za-z0-9]{1,15}$/.test(cleanAlias)) {
      Alert.alert(
        "Error",
        "El alias debe tener maximo 15 caracteres, sin espacios y solo letras o numeros.",
      );
      return;
    }

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert("Error", "El correo no tiene un formato valido.");
      return;
    }

    setSaving(true);

    try {
      const data = await callApi({
        endpoint: "/auth/profile",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session?.user?.id,
          name: cleanName,
          alias: cleanAlias,
          photoUrl,
          email: cleanEmail,
        },
      });

      onUpdateSession({
        ...session,
        user: data.user || session.user,
      });

      Alert.alert(
        "Correcto",
        "Perfil actualizado correctamente. Si cambiaste el correo, deberas confirmarlo antes de que quede activo.",
      );
      onBack();
    } catch (error) {
      Alert.alert("Error", error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <Text style={styles.formTitle}>Configurar perfil</Text>
      <Text style={styles.formSubtitle}>Edita tus datos personales.</Text>

      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        placeholder="Tu nombre"
      />

      <TextField
        label="Alias"
        value={alias}
        onChangeText={setAlias}
        placeholder="Alias sin espacios"
      />

      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        placeholder="correo@dominio.com"
        keyboardType="email-address"
      />

      <Text style={styles.label}>Foto de perfil</Text>

      {photoUrl ? (
        <Image source={{ uri: photoUrl }} style={styles.profileImage} />
      ) : null}

      <Pressable style={styles.secondaryButton} onPress={pickImage}>
        <Text style={styles.secondaryButtonText}>Seleccionar foto</Text>
      </Pressable>

      <TextField
        label="Foto URL (opcional)"
        value={photoUrl}
        onChangeText={setPhotoUrl}
        placeholder="https://..."
      />

      <Pressable
        onPress={onSubmit}
        disabled={saving}
        style={[styles.primaryButton, saving && styles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Guardar perfil</Text>
        )}
      </Pressable>

      <Pressable onPress={onBack} style={styles.linkButton}>
        <Text style={styles.linkText}>Volver</Text>
      </Pressable>
    </ScrollView>
  );
};

const PreferencesScreen = ({ session, onBack, onUpdateSession }) => {
  const [language, setLanguage] = useState(session?.user?.language || "es");
  const [theme, setTheme] = useState(session?.user?.theme || "SYSTEM");
  const [explicitContent, setExplicitContent] = useState(
    session?.user?.explicitContent || false,
  );
  const [showRecentActivity, setShowRecentActivity] = useState(
    session?.user?.showRecentActivity || false,
  );
  const [orderNotifications, setOrderNotifications] = useState(
    session?.user?.orderNotifications || false,
  );
  const [promotionNotifications, setPromotionNotifications] = useState(
    session?.user?.promotionNotifications || false,
  );
  const [saving, setSaving] = useState(false);

  const requestNotificationPermission = async () => {
    if (IS_EXPO_GO) {
      Alert.alert(
        "Expo Go",
        "Las notificaciones push no estan disponibles en Expo Go. Usa un development build para probarlas.",
      );
      return false;
    }

    const Notifications = getNotificationsModule();
    if (!Notifications) {
      Alert.alert(
        "Error",
        "No se pudo cargar el modulo de notificaciones en este dispositivo.",
      );
      return false;
    }

    const current = await Notifications.getPermissionsAsync();

    if (current.granted) {
      return true;
    }

    const requested = await Notifications.requestPermissionsAsync();

    if (!requested.granted) {
      Alert.alert(
        "Permiso requerido",
        "Para recibir notificaciones debes activarlas desde la configuracion del telefono.",
      );
      return false;
    }

    return true;
  };

  const toggleOrderNotifications = async () => {
    if (!orderNotifications) {
      const allowed = await requestNotificationPermission();
      if (!allowed) return;
    }

    setOrderNotifications(!orderNotifications);
  };

  const togglePromotionNotifications = async () => {
    if (!promotionNotifications) {
      const allowed = await requestNotificationPermission();
      if (!allowed) return;
    }

    setPromotionNotifications(!promotionNotifications);
  };

  const onSubmit = async () => {
    setSaving(true);

    try {
      const data = await callApi({
        endpoint: "/auth/preferences",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session?.user?.id,
          language,
          theme,
          explicitContent,
          showRecentActivity,
          orderNotifications,
          promotionNotifications,
        },
      });

      onUpdateSession({
        ...session,
        user: {
          ...session.user,
          ...(data.user || {}),
          language,
          theme,
          explicitContent,
          showRecentActivity,
          orderNotifications,
          promotionNotifications,
        },
      });

      Alert.alert("Correcto", "Preferencias actualizadas correctamente.");
      onBack();
    } catch (error) {
      Alert.alert("Error", error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <Text style={styles.formTitle}>
        {language === "es" ? "Preferencias" : "Preferences"}
      </Text>

      <Text style={styles.formSubtitle}>
        {language === "es"
          ? "Configura idioma, tema, contenido, notificaciones y privacidad."
          : "Configure language, theme, content, notifications and privacy."}
      </Text>

      <Text style={styles.label}>Idioma</Text>
      <View style={styles.optionRow}>
        <OptionButton
          label="es"
          active={language === "es"}
          onPress={() => setLanguage("es")}
        />
        <OptionButton
          label="en"
          active={language === "en"}
          onPress={() => setLanguage("en")}
        />
      </View>

      <Text style={styles.label}>Tema</Text>
      <View style={styles.optionColumn}>
        <OptionButton
          label="LIGHT"
          active={theme === "LIGHT"}
          onPress={() => setTheme("LIGHT")}
        />
        <OptionButton
          label="DARK"
          active={theme === "DARK"}
          onPress={() => setTheme("DARK")}
        />
        <OptionButton
          label="SYSTEM"
          active={theme === "SYSTEM"}
          onPress={() => setTheme("SYSTEM")}
        />
      </View>

      <Pressable
        style={[styles.selector, explicitContent && styles.optionButtonActive]}
        onPress={() => setExplicitContent(!explicitContent)}
      >
        <Text style={styles.selectorText}>
          Contenido explicito: {explicitContent ? "Activado" : "Desactivado"}
        </Text>
      </Pressable>

      {!explicitContent ? (
        <Text style={styles.formSubtitle}>
          El contenido marcado como explicito sera ocultado por tus
          preferencias.
        </Text>
      ) : null}

      <Pressable
        style={[
          styles.selector,
          showRecentActivity && styles.optionButtonActive,
        ]}
        onPress={() => setShowRecentActivity(!showRecentActivity)}
      >
        <Text style={styles.selectorText}>
          Mostrar actividad reciente:{" "}
          {showRecentActivity ? "Activado" : "Desactivado"}
        </Text>
      </Pressable>

      <Pressable
        style={[
          styles.selector,
          orderNotifications && styles.optionButtonActive,
        ]}
        onPress={toggleOrderNotifications}
      >
        <Text style={styles.selectorText}>
          Notificaciones de pedido:{" "}
          {orderNotifications ? "Activadas" : "Desactivadas"}
        </Text>
      </Pressable>

      <Pressable
        style={[
          styles.selector,
          promotionNotifications && styles.optionButtonActive,
        ]}
        onPress={togglePromotionNotifications}
      >
        <Text style={styles.selectorText}>
          Notificaciones promocionales:{" "}
          {promotionNotifications ? "Activadas" : "Desactivadas"}
        </Text>
      </Pressable>

      <Pressable
        onPress={onSubmit}
        disabled={saving}
        style={[styles.primaryButton, saving && styles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Guardar preferencias</Text>
        )}
      </Pressable>

      <Pressable onPress={onBack} style={styles.linkButton}>
        <Text style={styles.linkText}>Volver</Text>
      </Pressable>
    </ScrollView>
  );
};

export default function App() {
  const [screen, setScreen] = useState("home");
  const [session, setSession] = useState(null);
  const [prefillEmail, setPrefillEmail] = useState("");

  const goLogin = () => setScreen("login");
  const goRegister = () => setScreen("register");
  const goHome = () => setScreen("home");
  const goDashboard = () => setScreen("dashboard");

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

      {screen === "home" ? (
        <HomeScreen onGoLogin={goLogin} onGoRegister={goRegister} />
      ) : null}

      {screen === "register" ? (
        <RegisterScreen onBack={goHome} onRegistered={onRegistered} />
      ) : null}

      {screen === "login" ? (
        <LoginScreen
          onBack={goHome}
          onLoggedIn={onLoggedIn}
          initialEmail={prefillEmail}
        />
      ) : null}

      {screen === "dashboard" ? (
        <DashboardScreen
          session={session}
          onLogout={onLogout}
          onGoChangePassword={() => setScreen("changePassword")}
          onGoProfile={() => setScreen("profile")}
          onGoPreferences={() => setScreen("preferences")}
        />
      ) : null}

      {screen === "changePassword" ? (
        <ChangePasswordScreen session={session} onBack={goDashboard} />
      ) : null}

      {screen === "profile" ? (
        <ProfileScreen
          session={session}
          onBack={goDashboard}
          onUpdateSession={setSession}
        />
      ) : null}

      {screen === "preferences" ? (
        <PreferencesScreen
          session={session}
          onBack={goDashboard}
          onUpdateSession={setSession}
        />
      ) : null}

      <StatusBar style="light" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  profileImage: {
    width: 90,
    height: 90,
    borderRadius: 45,
    marginBottom: 12,
    alignSelf: "center",
  },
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
  heroCard: {
    marginTop: 30,
    marginBottom: 34,
    width: "100%",
    borderRadius: 22,
    paddingVertical: 24,
    paddingHorizontal: 20,
    backgroundColor: "#152d3e",
    borderWidth: 1,
    borderColor: "#2f9e9a",
    alignItems: "center",
  },
  heroText: {
    color: "#dff5f2",
    fontSize: 16,
    fontWeight: "600",
  },
  heroTruck: {
    fontSize: 36,
    marginBottom: 8,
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
    marginTop: 8,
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
    paddingVertical: 12,
    marginBottom: 10,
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
    marginBottom: 10,
  },
  optionColumn: {
    gap: 8,
    marginTop: 8,
    marginBottom: 10,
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
    marginBottom: 10,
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
