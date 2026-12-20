import React, { useState, useEffect } from 'react';
import RecipeList from './components/RecipeList';
import RecipeDetail from './components/RecipeDetail';
import './App.css';
import { supabase, useSupabase } from './lib/supabaseClient';
import { getOrCreateProfile } from './lib/profile';
import { setAdminUserId } from './lib/config';
import { Link, useLocation } from 'react-router-dom';
import { logPageView } from './lib/analytics';
import Icon from './components/Icon';
import { hebrew } from './data/hebrew';

// The baby chef logo (public/logo.png)
const LOGO_URL = `${import.meta.env.BASE_URL}logo.png`;

const CREDIT_NAME = 'Miriam Dissen';
const CREDIT_URL = 'https://www.linkedin.com/in/miriam-dissen/';
const REPO_URL = 'https://github.com/miriamdi/family-recipes';

// Email not on the family list: offer to send the admin a request to add it.
async function requestAccess(email) {
  const name = window.prompt(
    'האימייל הזה עוד לא ברשימת המשפחה.\nאפשר לשלוח בקשה להוספה. נא לכתוב את השם שלך:'
  );
  if (name === null) return;
  const { data, error } = await supabase.rpc('request_access', { p_email: email, p_name: name });
  if (error) {
    console.error('Access request error:', error);
    alert('האימייל שלך לא מעודכן במערכת');
  } else if (data === 'approved') {
    alert('האימייל כבר ברשימה, נא לנסות להתחבר שוב');
  } else if (data === 'invalid') {
    alert('כתובת האימייל לא תקינה');
  } else if (data === 'limited') {
    alert('אי אפשר לשלוח בקשות כרגע, נא לנסות שוב מחר');
  } else {
    alert('הבקשה נשלחה! אחרי האישור אפשר יהיה להתחבר עם האימייל הזה.');
  }
}

function AuthControls({ user, displayName }) {
  const login = async () => {
    if (!useSupabase || !supabase) {
      // Supabase not configured: don't throw or show a blocking alert during CI/build.
      // The App renders a persistent, dismissible banner explaining the fallback.
      console.warn('Authentication not configured for this deployment — using local fallback.');
      return;
    }

    let email = window.prompt('נא להכניס את האימייל שלך לקבלת לינק להתחברות');
    if (!email) return;
    email = email.trim().toLowerCase();
    // Same rule as request_access() in 10_access_requests.sql.
    if (email.length > 254 || !/^[^@\s<>"']+@[^@\s<>"']+\.[^@\s<>"']+$/.test(email)) {
      alert('כתובת האימייל לא תקינה');
      return;
    }

    try {
      const { data: approved, error } = await supabase.rpc('is_email_approved', { p_email: email });

      if (error) throw error;
      if (!approved) {
        await requestAccess(email);
        return;
      }

      const { error: signErr } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: window.location.origin + import.meta.env.BASE_URL,
        },
      });

      if (signErr) throw signErr;
      alert('נשלח לינק עריכה לאימייל — נא לבדוק גם בספאם');
    } catch (err) {
      console.error('Magic link error:', err);
      const msg = err?.message || err?.status || 'שגיאה בשליחת לינק';
      alert(msg);
    }
  };


  return (
    user ? (
      <Link to="/me" className="header-pill header-user-pill" title="החשבון שלי: השם, המתכונים, התמונות והתנתקות">
        <span aria-hidden="true">👤</span>{displayName || 'החשבון שלי'}
      </Link>
    ) : (
      <button className="header-pill" onClick={login}>
        <span aria-hidden="true">👤</span>התחברות<span className="hide-on-phone">באמצעות אימייל</span>
      </button>
    )
  );
}


function App({ children }) {
  const [user, setUser] = useState(null);
  const [displayName, setDisplayName] = useState(null);
  const [showSupabaseBanner, setShowSupabaseBanner] = useState(true);
  const [userLoading, setUserLoading] = useState(true);
  // The user id whose admin check has finished (see is_admin() in supabase/setup/01)
  const [adminCheckedFor, setAdminCheckedFor] = useState(null);

  const { pathname, search } = useLocation();
  useEffect(() => { logPageView(pathname, search); }, [pathname, search]);

  useEffect(() => {
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'he';
  }, []);

  useEffect(() => {
    if (!useSupabase || !supabase) {
      setUserLoading(false);
      return;
    }
    let subscription = null;
    (async () => {
      setUserLoading(true);
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) setUser(data.session.user);
      setUserLoading(false);
    })();

    // subscribe to auth changes and ensure we unsubscribe on cleanup
    const listener = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
    });
    // listener shape may be { data: { subscription } } or contain subscription directly
    subscription = listener?.data?.subscription ?? listener?.subscription ?? null;

    return () => {
      try {
        subscription?.unsubscribe?.();
      } catch (err) {
        // ignore cleanup errors
      }
    };
  }, []);

  // Ask the database whether this user is the admin; isAdminUser() reads the answer.
  useEffect(() => {
    if (!user?.id || !supabase) {
      setAdminUserId(null);
      setAdminCheckedFor(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc('is_admin');
      if (cancelled) return;
      if (error) console.warn('Admin check failed:', error.message);
      setAdminUserId(data === true ? user.id : null);
      setAdminCheckedFor(user.id);
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  // Still loading until both the session and the admin check are known
  const authLoading = userLoading || Boolean(user?.id && adminCheckedFor !== user.id);

  useEffect(() => {
    if (!user) {
      setDisplayName(null);
      return;
    }
    // Only try to fetch/create a profile if we don't already have a displayName
    if (!displayName) {
      (async () => {
        const name = await getOrCreateProfile(user);
        if (name) setDisplayName(name);
      })();
    }
  }, [user]);

  return (
    <div className="app">
      {/* non-blocking banner when Supabase isn't configured */}
      {(!useSupabase || !supabase) && showSupabaseBanner && (
        <div className="supabase-banner" role="status" aria-live="polite">
          <div>
            <strong>Supabase not configured:</strong>
            &nbsp;this deployment is using the local fallback (cloud features disabled).
            Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> and rebuild to enable them.
          </div>
          <button className="supabase-banner__dismiss" onClick={() => setShowSupabaseBanner(false)} aria-label="Dismiss">✕</button>
        </div>
      )}

      {/* Soft banner: the title on the home page, a slim strip with a home link on the other pages */}
      <header className={`site-header${pathname === '/' ? ' site-header--home' : ''}`}>
        {/* Right: stats on the home page, "back to the recipes" elsewhere. Middle: the logo. Left: login / my account. */}
        <div className="top-bar">
          <div className="top-bar__start">
            {pathname === '/'
              ? <Link to="/stats" className="header-pill"><Icon name="chart" /> סטטיסטיקות</Link>
              : <Link to="/" className="header-pill header-back"><Icon name="arrowBack" /> חזרה למתכונים</Link>}
          </div>
          <div className="top-bar__middle">
            {pathname !== '/' && (
              <Link to="/" className="site-header__mini"><img src={LOGO_URL} alt="" /> <span>{hebrew.title}</span></Link>
            )}
          </div>
          <div className="top-bar__end">
          <AuthControls user={user} setUser={setUser} displayName={displayName} setDisplayName={setDisplayName} userLoading={userLoading} />
          </div>
        </div>
        {pathname === '/' && (
          <div className="site-header__brand">
            <span className="site-header__badge"><img src={LOGO_URL} alt="" /></span>
            <h1 className="site-header__title">{hebrew.title}</h1>
            <p className="site-header__subtitle">{hebrew.subtitle}</p>
          </div>
        )}
      </header>

      {React.Children.map(children, child => {
        // If this child is a Routes element, clone its Route children so their
        // `element` props receive the auth props (user, displayName, userLoading).
        if (React.isValidElement(child) && child.props && child.props.children) {
          const newChildren = React.Children.map(child.props.children, routeChild => {
            if (
              React.isValidElement(routeChild) &&
              routeChild.props &&
              routeChild.props.element &&
              React.isValidElement(routeChild.props.element)
            ) {
              const newElement = React.cloneElement(routeChild.props.element, { user, displayName, setDisplayName, userLoading: authLoading });
              return React.cloneElement(routeChild, { ...routeChild.props, element: newElement });
            }
            return routeChild;
          });
          return React.cloneElement(child, { ...child.props, children: newChildren });
        }

        return React.isValidElement(child)
          ? React.cloneElement(child, { user, displayName, setDisplayName, userLoading: authLoading })
          : child;
      })}

      <footer className="site-credit" dir="ltr">
        by <a href={CREDIT_URL} target="_blank" rel="noopener noreferrer">{CREDIT_NAME}</a>{' '}
        <span className="site-credit__heart" aria-hidden="true">♥</span>
        {' · '}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
        <div className="site-credit__note">
          Open source. You are welcome to use it,{' '}
          <span className="site-credit__line">contribute, and cook with your family.</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
