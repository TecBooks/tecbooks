import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
  Alert,
  Link as MuiLink,
} from "@mui/material";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import GenericHeader from "@/components/global/GenericHeader";
import { useAuth } from "@/contexts/AuthContext";
import {
  loginRequest,
  registerRequest,
  forgotPasswordRequest,
} from "@/sims/project-feasibility/api/auth.api";
import "./Login.css";

const signInSchema = z.object({
  email: z
    .string()
    .min(1, "Please fill in all fields")
    .email("Invalid email format"),
  password: z.string().min(1, "Please fill in all fields"),
});

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .min(1, "Please fill in all fields")
    .email("Invalid email format"),
});

const signUpSchema = z.object({
  firstName: z.string().min(1, "Please fill in all fields"),
  lastName: z.string().min(1, "Please fill in all fields"),
  email: z
    .string()
    .min(1, "Please fill in all fields")
    .email("Invalid email format"),
  password: z.string().min(8, "Password must be at least 8 characters long"),
});

const SIGN_IN_ERROR_MESSAGES = {
  form_identifier_not_found: "Please sign up or contact the administrator",
  user_banned: "Account deactivated, contact the administrator",
  form_password_incorrect: "Incorrect password",
};

const SIGN_UP_ERROR_MESSAGES = {
  email_already_registered: "An account with this email already exists",
  weak_password: "Password is too weak, please choose a stronger one",
};

function useCompleteAuth(redirectTo) {
  const { login } = useAuth();
  const navigate = useNavigate();

  return (user) => {
    login(user);
    navigate(redirectTo, { replace: true });
  };
}

function ForgotPasswordForm({ onBack }) {
  const [sent, setSent] = React.useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = async ({ email }) => {
    try {
      await forgotPasswordRequest(email);
    } catch {
      // Silencioso a proposito - el backend ya no revela si el email existe,
      // asi que el frontend tampoco distingue "no existe" de "fallo de red".
    }
    setSent(true);
  };

  if (sent) {
    return (
      <Box className="auth-form-inner">
        <Typography variant="h5" sx={{ fontWeight: 700, color: "#073a5a" }}>
          Check your email
        </Typography>
        <Typography variant="body2" color="text.secondary">
          If that email has an account, we sent a link to reset your password.
          It expires in 15 minutes.
        </Typography>
        <MuiLink
          component="button"
          type="button"
          onClick={onBack}
          underline="hover"
          sx={{ mt: 1 }}
        >
          Back to Sign In
        </MuiLink>
      </Box>
    );
  }

  return (
    <Box
      component="form"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="auth-form-inner"
    >
      <Typography variant="h5" sx={{ fontWeight: 700, color: "#073a5a" }}>
        Reset Password
      </Typography>

      <Typography variant="body2" color="text.secondary">
        Enter your email and we'll send you a link to reset your password.
      </Typography>

      <TextField
        label="Email"
        type="email"
        size="small"
        {...register("email")}
        error={!!errors.email}
        helperText={errors.email?.message}
      />

      <Button
        type="submit"
        variant="contained"
        disabled={isSubmitting}
        sx={{ bgcolor: "#073a5a", borderRadius: 999, py: 1, mt: 1 }}
      >
        Send Reset Link
      </Button>

      <MuiLink
        component="button"
        type="button"
        onClick={onBack}
        underline="hover"
        sx={{ mt: 1 }}
      >
        Back to Sign In
      </MuiLink>
    </Box>
  );
}

function SignInForm({ onSwitch, onForgotPassword, redirectTo }) {
  const completeAuth = useCompleteAuth(redirectTo);
  const [showPassword, setShowPassword] = React.useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(signInSchema) });

  const onSubmit = async ({ email, password }) => {
    try {
      const { user } = await loginRequest(email, password);
      completeAuth(user);
    } catch (err) {
      const code = err.response?.data?.error;
      setError("root", {
        message:
          SIGN_IN_ERROR_MESSAGES[code] || "Unable to sign in, please try again",
      });
    }
  };

  return (
    <Box
      component="form"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="auth-form-inner"
    >
      <Typography variant="h5" sx={{ fontWeight: 700, color: "#073a5a" }}>
        Sign In
      </Typography>

      {errors.root && <Alert severity="error">{errors.root.message}</Alert>}

      <TextField
        label="Email"
        type="email"
        size="small"
        {...register("email")}
        error={!!errors.email}
        helperText={errors.email?.message}
      />

      <TextField
        label="Password"
        type={showPassword ? "text" : "password"}
        size="small"
        {...register("password")}
        error={!!errors.password}
        helperText={errors.password?.message}
        InputProps={{
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                edge="end"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
              </IconButton>
            </InputAdornment>
          ),
        }}
      />

      <MuiLink
        component="button"
        type="button"
        onClick={onForgotPassword}
        underline="hover"
        sx={{ alignSelf: "flex-end", fontSize: "0.8rem" }}
      >
        Forgot password?
      </MuiLink>

      <Button
        type="submit"
        variant="contained"
        disabled={isSubmitting}
        sx={{ bgcolor: "#073a5a", borderRadius: 999, py: 1, mt: 1 }}
      >
        Sign In
      </Button>

      <MuiLink
        component="button"
        type="button"
        onClick={onSwitch}
        underline="hover"
        sx={{ display: { xs: "block", sm: "none" }, mt: 1 }}
      >
        Don't have an account? Sign Up
      </MuiLink>
    </Box>
  );
}

function SignUpForm({ onSwitch, redirectTo }) {
  const completeAuth = useCompleteAuth(redirectTo);
  const [showPassword, setShowPassword] = React.useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(signUpSchema) });

  const onSubmit = async ({ firstName, lastName, email, password }) => {
    try {
      const { user } = await registerRequest({
        email,
        password,
        first_name: firstName,
        last_name: lastName,
      });
      completeAuth(user);
    } catch (err) {
      const code = err.response?.data?.error;
      setError("root", {
        message:
          SIGN_UP_ERROR_MESSAGES[code] ||
          "Unable to create account, please try again",
      });
    }
  };

  return (
    <Box
      component="form"
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="auth-form-inner"
    >
      <Typography variant="h5" sx={{ fontWeight: 700, color: "#073a5a" }}>
        Create Account
      </Typography>

      {errors.root && <Alert severity="error">{errors.root.message}</Alert>}

      <TextField
        label="First Name"
        size="small"
        {...register("firstName")}
        error={!!errors.firstName}
        helperText={errors.firstName?.message}
      />

      <TextField
        label="Last Name"
        size="small"
        {...register("lastName")}
        error={!!errors.lastName}
        helperText={errors.lastName?.message}
      />

      <TextField
        label="Email"
        type="email"
        size="small"
        {...register("email")}
        error={!!errors.email}
        helperText={errors.email?.message}
      />

      <TextField
        label="Password"
        type={showPassword ? "text" : "password"}
        size="small"
        {...register("password")}
        error={!!errors.password}
        helperText={errors.password?.message || "At least 8 characters"}
        InputProps={{
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                edge="end"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
              </IconButton>
            </InputAdornment>
          ),
        }}
      />

      <Button
        type="submit"
        variant="contained"
        disabled={isSubmitting}
        sx={{ bgcolor: "#073a5a", borderRadius: 999, py: 1, mt: 1 }}
      >
        Sign Up
      </Button>

      <MuiLink
        component="button"
        type="button"
        onClick={onSwitch}
        underline="hover"
        sx={{ display: { xs: "block", sm: "none" }, mt: 1 }}
      >
        Already have an account? Sign In
      </MuiLink>
    </Box>
  );
}

const POST_LOGIN_REDIRECT = "/home";

function Login() {
  const location = useLocation();
  const redirectTo =
    typeof location.state?.from === "string"
      ? location.state.from
      : POST_LOGIN_REDIRECT;
  const [rightPanelActive, setRightPanelActive] = React.useState(false);
  const [showForgotPassword, setShowForgotPassword] = React.useState(false);

  return (
    <>
      <GenericHeader pageName="Sign In" />
      <Box className="auth-wrapper">
        <Box
          className={`auth-container${rightPanelActive ? " right-panel-active" : ""}`}
        >
          <Box className="auth-form-container auth-sign-up-container">
            <SignUpForm
              onSwitch={() => setRightPanelActive(false)}
              redirectTo={redirectTo}
            />
          </Box>

          <Box className="auth-form-container auth-sign-in-container">
            {showForgotPassword ? (
              <ForgotPasswordForm onBack={() => setShowForgotPassword(false)} />
            ) : (
              <SignInForm
                onSwitch={() => setRightPanelActive(true)}
                onForgotPassword={() => setShowForgotPassword(true)}
                redirectTo={redirectTo}
              />
            )}
          </Box>

          <Box className="auth-overlay-container">
            <Box className="auth-overlay">
              <Box className="auth-overlay-panel auth-overlay-left">
                <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
                  Welcome Back!
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Already have an account? Sign in to keep exploring your
                  projects.
                </Typography>
                <Button
                  variant="outlined"
                  className="auth-ghost-btn"
                  onClick={() => setRightPanelActive(false)}
                >
                  Sign In
                </Button>
              </Box>

              <Box className="auth-overlay-panel auth-overlay-right">
                <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
                  Hello, Friend!
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Don't have an account yet? Sign up and start your project
                  feasibility simulation.
                </Typography>
                <Button
                  variant="outlined"
                  className="auth-ghost-btn"
                  onClick={() => setRightPanelActive(true)}
                >
                  Sign Up
                </Button>
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
    </>
  );
}

export default Login;
