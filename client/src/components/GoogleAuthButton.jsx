import { useEffect, useRef } from "react";

// Module-level singleton state to prevent duplicate google.accounts.id.initialize calls
let globalInitializedClientId = null;
let activeSuccessHandler = null;
let activeErrorHandler = null;

export const GoogleAuthButton = ({
  onSuccess,
  onError,
  text = "signin_with",
  theme = "outline",
  size = "large",
  width = 350,
}) => {
  const buttonContainerRef = useRef(null);
  const clientId = process.env.REACT_APP_GOOGLE_CLIENT_ID || "";

  // Always keep handlers up to date without triggering re-initialization
  useEffect(() => {
    activeSuccessHandler = onSuccess;
    activeErrorHandler = onError;
  }, [onSuccess, onError]);

  useEffect(() => {
    if (!clientId) {
      console.warn("REACT_APP_GOOGLE_CLIENT_ID is not configured in environment");
      return;
    }

    let isSubscribed = true;

    const setupButton = () => {
      if (!isSubscribed || !buttonContainerRef.current || !window.google?.accounts?.id) {
        return;
      }

      // Initialize once per unique client ID to prevent "initialize() called multiple times" warning
      if (globalInitializedClientId !== clientId) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (credentialResponse) => {
            if (credentialResponse && credentialResponse.credential) {
              if (activeSuccessHandler) {
                activeSuccessHandler(credentialResponse.credential);
              }
            } else {
              if (activeErrorHandler) {
                activeErrorHandler();
              }
            }
          },
        });
        globalInitializedClientId = clientId;
      }

      // Ensure button width is a valid integer between 200 and 400 pixels
      const parsedWidth = Number(width) || 350;
      const validWidth = Math.min(Math.max(parsedWidth, 200), 400);

      buttonContainerRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(buttonContainerRef.current, {
        theme,
        size,
        text,
        width: validWidth,
        shape: "rectangular",
      });
    };

    if (window.google?.accounts?.id) {
      setupButton();
    } else {
      const pollTimer = setInterval(() => {
        if (window.google?.accounts?.id) {
          clearInterval(pollTimer);
          setupButton();
        }
      }, 50);

      return () => {
        isSubscribed = false;
        clearInterval(pollTimer);
      };
    }

    return () => {
      isSubscribed = false;
    };
  }, [clientId, theme, size, text, width]);

  return (
    <div className="w-full flex justify-center">
      <div ref={buttonContainerRef} className="min-h-[44px] flex justify-center" />
    </div>
  );
};

export default GoogleAuthButton;
