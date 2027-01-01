import React from "react";
import { useNavigate } from "react-router-dom";
import IconButton from "@mui/material/IconButton";
import { useAuth } from "@/contexts/AuthContext";
import LogoutIcon from "@mui/icons-material/Logout";
// import Select from './Select'

function Header() {
  const navigate = useNavigate();
  const { logout } = useAuth();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="landing-header-container">
      <nav className="landing-nav">
        <p>
          <a href="#users-page">About</a>
        </p>
        <p>
          <a href="#tecbooks-page">TECBooks</a>
        </p>
        <p>
          <a href="#mxrep-page">MxRep</a>
        </p>
        <p>
          <a href="#sims-page">Simulators</a>
        </p>
        <p>
          <a href="#footer">Contact</a>
        </p>
        <button
          aria-label="log out"
          onClick={handleLogout}
          className="logout-btn"
        >
          <LogoutIcon />
        </button>
      </nav>
    </div>
  );
}

export default Header;
