import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';

import { hebrew } from '../data/hebrew';
import './RecipeDetail.css';
import { supabase, useSupabase } from '../lib/supabaseClient';
import { processImageForUpload } from '../lib/imageUtils';
import { splitTitleEmoji } from '../lib/emojiUtils';
import Icon from './Icon';
import { logCooked, logShare, whatsappShareUrl, hasSharePage, fetchRecipeViews } from '../lib/analytics';
import { formatAmountToFraction, parseAmountToDecimal, formatMinutesHebrew, splitNumberParts, agreeWithAmount, convertScaledUnit, roundAmount, isApproximate, servingsFromRow } from '../lib/formatUtils';
import ImageUploader from './ImageUploader';
import FamilyPhotoUpload from './FamilyPhotoUpload';
import FamilyEditSuggestion from './FamilyEditSuggestion';
import { getFamilyKey } from '../lib/familySubmit';
import ImageGallery from './ImageGallery';
import AddRecipe from './AddRecipe';
import TutorialMedia from './TutorialMedia';
import TutorialBody from './TutorialBody';
import { isTutorialCategory, hasRealIngredients, splitSteps, parseMedia, removeMediaFiles } from '../lib/tutorial';
import { isAdminUser } from '../lib/config';

// List of units for which the amount should be omitted
const OMIT_AMOUNT_UNITS = ['קורט', 'חופן'];
// List of units that should not be displayed at all
const OMIT_UNIT_DISPLAY = ['יחידה', 'יחידות'];

// Amount text, unit and name of a structured ingredient. Fixes amounts typed into the unit field
// (e.g. unit "כוסות 1/4" -> amount "1/4", unit "כוסות").
function normalizeIngredient(ing) {
  let amountRaw = (ing.amount_raw != null && String(ing.amount_raw).trim() !== '') ? String(ing.amount_raw).trim() : null;
  let unit = (ing.unit || '').trim();
  // If amount missing but unit contains a fraction (e.g. "כוסות 1/4"), extract it
  const fracFinder = /(\d+\s+\d+\/\d+|\d+\/\d+|[½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅒]|\d+(?:[.,]\d+)?)/;
  if ((!amountRaw || amountRaw === '') && unit) {
    const m = unit.match(fracFinder);
    if (m) {
      amountRaw = m[0];
      unit = unit.replace(m[0], '').trim();
    }
  }
  // If both amount and unit contain numbers/fractions, merge into mixed amount
  if (amountRaw && unit) {
    const m2 = unit.match(fracFinder);
    if (m2) {
      amountRaw = `${amountRaw} ${m2[0]}`;
      unit = unit.replace(m2[0], '').trim();
    }
  }
  const name = ing.product_name || ing.name || '';
  return { amountRaw, unit, name };
}

export default function RecipeDetail({ recipeId, user, displayName }) {
  const [allRecipes, setAllRecipes] = useState([]);
  const [recipeImages, setRecipeImages] = useState([]);
  const [message, setMessage] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [reactions, setReactions] = useState({});
  const [views, setViews] = useState(null);   // times this recipe was opened

  useEffect(() => {
    let alive = true;
    fetchRecipeViews().then(v => { if (alive) setViews(v[recipeId] || 0); });
    return () => { alive = false; };
  }, [recipeId]);
  const [sharePage, setSharePage] = useState(false); // is there a share page with this recipe's photo?
  useEffect(() => {
    let alive = true;
    hasSharePage(recipeId).then(ok => { if (alive) setSharePage(ok); });
    return () => { alive = false; };
  }, [recipeId]);
  const [isEditing, setIsEditing] = useState(false);
  // Recipe scaling (half / double / any factor). Kept only in memory, so a refresh returns to the original.
  const [scale, setScale] = useState(1);
  const [scaleInput, setScaleInput] = useState('');
  // Scale by one ingredient: click its amount, type what you have ("500 גרם קמח" -> 400) -> everything x0.8
  const [editAmountIdx, setEditAmountIdx] = useState(null);
  const [editAmountValue, setEditAmountValue] = useState('');
  const [scaleByLabel, setScaleByLabel] = useState(null); // { have, label } for "(לפי 1⅒ כוס סוכר)"
  // The ingredient whose amount the user typed: { idx, have, unit, ratio }. It is shown exactly as typed
  // (not rounded); every other scaled amount is rounded to something you can measure.
  const [anchor, setAnchor] = useState(null);
  const isScaled = Math.abs(scale - 1) > 1e-9;
  // Render text with every number in it formatted (and, when scaled, multiplied and rounded).
  // Changed numbers get the .amount-scaled color. Zero-like tokens (e.g. "00" flour) are left alone.
  // When scaled, a word right after a scaled number is put in singular/plural to match ("1 כוס" x2 -> "2 כוסות").
  // mult: what to multiply each number by (default `scale`; differs when the unit is converted, e.g. גרם -> ק"ג).
  // unitWord: the unit used for rounding (roundAmount); by default the word right after each number.
  const renderNumbers = (text, { formatAll = false, onlyWithUnit = false, mult = scale, unitWord = null } = {}) => {
    let prevScaled = null; // scaled value of the number just before the current text part
    const parts = splitNumberParts(text, { onlyWithUnit });
    return parts.map((p, i) => {
      if (p.value == null || !(p.value > 0)) {
        const after = prevScaled;
        prevScaled = (p.value == null && /^\s*(?:-|–|עד|או)\s*$/.test(p.text)) ? prevScaled : null;
        if (isScaled && after != null) {
          const m = p.text.match(/^(\s*-?\s*)([א-ת"״']+(?: אדמה)?)/);
          if (m) {
            const agreed = agreeWithAmount(m[2], after);
            if (agreed !== m[2]) {
              return <React.Fragment key={i}>{m[1]}<span className="amount-scaled">{agreed}</span>{p.text.slice(m[0].length)}</React.Fragment>;
            }
          }
        }
        return <React.Fragment key={i}>{p.text}</React.Fragment>;
      }
      if (!isScaled) return formatAll ? <span key={i} className="num-ltr">{formatAmountToFraction(p.value)}</span> : <React.Fragment key={i}>{p.text}</React.Fragment>;
      // Unit for rounding: given, or the first word after this number (skipping a range "-3")
      let unitForRound = unitWord;
      if (unitForRound == null) {
        const next = parts.slice(i + 1).find(q => q.value == null && /[א-תa-zA-Z]/.test(q.text));
        unitForRound = next ? (next.text.match(/[א-ת"״'a-zA-Z]+/) || [''])[0] : '';
      }
      const v = roundAmount(p.value * mult, unitForRound);
      prevScaled = v;
      return <span key={i} className="amount-scaled num-ltr">{formatAmountToFraction(v)}</span>;
    });
  };
  // Unit / ingredient name in the form that matches the shown amount; changed words get the scaled color.
  // word: as written in the recipe; shownWord: the word to show (after unit conversion); amount: the shown amount.
  const renderAgreed = (word, amount, shownWord = word) => {
    if (!isScaled || amount == null) return word;
    const agreed = agreeWithAmount(shownWord, amount);
    return agreed === word ? word : <span className="amount-scaled">{agreed}</span>;
  };
  const applyCustomScale = () => {
    const f = parseAmountToDecimal(scaleInput);
    if (Number.isFinite(f) && f > 0) { setScale(f); setScaleByLabel(null); setAnchor(null); }
  };
  const setPresetScale = (f) => { setScale(f); setScaleInput(''); setScaleByLabel(null); setAnchor(null); };
  // shown: the amount as currently shown (the edit box starts with it).
  // base = the ingredient's original amount; ratio: unit conversion of the shown amount (e.g. 1/1000 when
  // grams are shown as ק"ג), so the typed amount is read in the unit that is shown (shownUnit).
  // label = "גרם קמח" for the note under the buttons.
  const startAmountEdit = (idx, shown) => {
    setEditAmountIdx(idx);
    setEditAmountValue(formatAmountToFraction(shown));
  };
  const applyAmountEdit = ({ idx, shown, base, ratio, shownUnit, label }) => {
    const have = parseAmountToDecimal(editAmountValue);
    setEditAmountIdx(null);
    if (!Number.isFinite(have) || !(have > 0) || !(base > 0)) return;
    if (Math.abs(have - shown) < 1e-9) return; // unchanged
    // Scale by exactly what was typed (1.1 stays 1.1); the other ingredients get rounded
    setScale(have / (base * ratio));
    setScaleInput('');
    setAnchor({ idx, have, unit: shownUnit, ratio });
    setScaleByLabel({ have, label });
  };
  // Multiplier as text: a kitchen fraction when it is a simple one (½, 1½), otherwise a rounded decimal (0.8)
  const formatFactor = (f) => (Math.abs(f * 12 - Math.round(f * 12)) < 1e-6 ? formatAmountToFraction(f) : String(Math.round(f * 100) / 100));

  const handleEditSave = async (updatedRecipe) => {
    if (!updatedRecipe) return;
    await saveUpdatedRecipe(updatedRecipe);
    setIsEditing(false);
    setMessage('העדכון נשמר בהצלחה');
    setTimeout(() => setMessage(''), 2000);
  };
  const MAX_IMAGES = 20;
  const [familyKey, setFamilyKey] = useState(() => getFamilyKey());
  const navigate = useNavigate();

  useEffect(() => {
    // If Supabase is configured, fetch the single recipe + reactions from the DB.
    if (useSupabase && supabase) {
      (async () => {
        try {
          const { data: dbRecipe, error: rErr } = await supabase
            .from('recipes')
            .select('*')
            .eq('id', recipeId)
            .maybeSingle();

          if (rErr) {
            console.error('[RecipeDetail] Fetch error:', rErr.code, rErr.message);
            throw rErr;
          }

          if (!dbRecipe) {
            console.warn('[RecipeDetail] Recipe not found in Supabase:', recipeId);
            setAllRecipes([]);
            setReactions({});
            setRecipeImages([]);
            return;
          }

          const normalized = { 
            ...dbRecipe, 
            prepTime: dbRecipe.prep_time, 
            cookTime: dbRecipe.cook_time,
            prep_time_text: dbRecipe.prep_time_text,
            cook_time_text: dbRecipe.cook_time_text,
            // Preserve textual servings separately and keep numeric `servings` for compatibility.
            servings_text: (dbRecipe.servings_text && dbRecipe.servings_text.trim()) ? dbRecipe.servings_text : null,
            servings: servingsFromRow(dbRecipe)
          };
          // Try to fetch the author's display name (profiles.display_name) and attach as proposerName
          try {
            if (dbRecipe.user_id) {
              const { data: prof, error: profErr } = await supabase
                .from('profiles')
                .select('display_name')
                .eq('user_id', dbRecipe.user_id)
                .maybeSingle();
              if (!profErr && prof?.display_name) {
                normalized.proposerName = prof.display_name;
              }
            }
          } catch (pfErr) {
            console.warn('[RecipeDetail] Failed to fetch proposer display_name:', pfErr?.message || pfErr);
          }

          setAllRecipes([normalized]);
          console.debug('[RecipeDetail] Recipe loaded:', { id: dbRecipe.id, title: dbRecipe.title });

          // Fetch recipe images from the new recipe_images table
          const { data: imgs, error: imgsErr } = await supabase
            .from('recipe_images')
            .select('*')
            .eq('recipe_id', recipeId)
            .order('created_at', { ascending: false });

          if (imgsErr) {
            console.warn('[RecipeDetail] Images fetch warning:', imgsErr.message);
          } else {
            setRecipeImages(imgs || []);
          }

          const { data: rx, error: rxErr } = await supabase.from('reactions').select('*').eq('recipe_id', recipeId).maybeSingle();
          if (rxErr && rxErr.code !== 'PGRST116') {
            console.warn('[RecipeDetail] Reactions fetch warning (non-blocking):', rxErr.message);
          }
          const reactionsMap = {};
          if (rx) reactionsMap[recipeId] = { likes: rx.likes || 0, liked: Boolean(localStorage.getItem('liked_' + recipeId)) };
          setReactions(reactionsMap);
        } catch (err) {
          console.error('[RecipeDetail] Supabase fetch failed:', err.message || err);
          // fallback to local behavior
          const userRecipes = JSON.parse(localStorage.getItem('userRecipes') || '[]');
          const found = userRecipes.find(r => String(r.id) === String(recipeId));
          if (found) {
            setAllRecipes([found]);
          } else {
            setAllRecipes([]);
          }
          const stored = JSON.parse(localStorage.getItem('recipeReactions') || '{}');
          setReactions(stored);
          setRecipeImages([]);
        }
      })();
      return;
    }

    // Local fallback when Supabase is not configured
    const userRecipes = JSON.parse(localStorage.getItem('userRecipes') || '[]');
    const found = userRecipes.find(r => String(r.id) === String(recipeId));
    if (found) {
      setAllRecipes([found]);
    } else {
      setAllRecipes([]);
    }
    const stored = JSON.parse(localStorage.getItem('recipeReactions') || '{}');
    setReactions(stored);
    setRecipeImages([]);
  }, [recipeId]);

  const recipe = allRecipes.find((r) => r.id === recipeId);

  if (!recipe) {
    return <div>הישארו על הקו, המתכון כבר עולה...</div>;
  }

  const isOwner = Boolean(user && recipe.user_id && recipe.user_id === user.id);
  const isAdmin = isAdminUser(user);
  const { media, lead: leadMedia, body: stepLines } = splitSteps(recipe.steps);
  const isTutorial = isTutorialCategory(recipe.category);
  const hasIngredients = hasRealIngredients(recipe.ingredients);
  // Guides are shown as text. Those with ingredients (a sauce, a ganache) look like a recipe, unless their text has headings or bullets.
  const asArticle = isTutorial && (!hasIngredients || stepLines.some(l => /^(?:#|[-•*]\s)/.test(String(l).trim())));
 


  const formatIngredient = (ing, idx) => {
    if (!ing) return '';
    if (typeof ing === 'string') return isScaled ? <span>{renderNumbers(ing)}</span> : ing; // old format
    if (ing.type === 'subtitle') return ing.text; // subtitle

    const { amountRaw, unit, name } = normalizeIngredient(ing);

    // If unit is in OMIT_UNIT_DISPLAY, omit it from display
    const showUnit = unit && !OMIT_UNIT_DISPLAY.includes(unit);
    const values = amountRaw ? splitNumberParts(amountRaw).map(p => p.value).filter(v => v != null && v > 0) : [];
    const base = values[0];
    const isAnchor = isScaled && anchor && idx != null && anchor.idx === idx;
    // When scaled, switch to a better unit if needed (1000 גרם -> 1 ק"ג, 8 כפות -> ½ כוס)
    const conv = (isScaled && !isAnchor && showUnit && values.length) ? convertScaledUnit(values, unit, scale) : null;
    const ratio = isAnchor ? anchor.ratio : (conv ? conv.ratio : 1);
    const shownUnit = isAnchor ? anchor.unit : (conv ? conv.unit : unit);
    // Rounded by the shown unit, or by the name when there is no unit ("3 ביצים")
    const roundWord = showUnit ? shownUnit : '';
    const shownValues = !isScaled ? values
      : isAnchor ? [anchor.have]
      : values.map(v => roundAmount(v * scale * ratio, roundWord));
    const shownMax = shownValues.length ? Math.max(...shownValues) : null;
    // "כ-" when rounding really changed an amount (never for the amount the user typed)
    const approx = isScaled && !isAnchor && values.some(v => isApproximate(v * scale * ratio, roundAmount(v * scale * ratio, roundWord)));
    const label = `${showUnit ? shownUnit + ' ' : ''}${name}`;
    const editable = base && idx != null;

    // Adjust amount display for fractions (use formatting helper to show nice unicode fractions)
    const amountElement = (() => {
      if (!amountRaw) return null;
      try {
        // Clicking the amount lets you type how much you have; the whole recipe scales to match
        if (editable && editAmountIdx === idx) {
          const editInfo = { idx, shown: shownValues[0], base, ratio, shownUnit, label };
          return (
            <input
              className="amount-edit"
              type="text"
              inputMode="decimal"
              autoFocus
              value={editAmountValue}
              onChange={(e) => setEditAmountValue(e.target.value)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); applyAmountEdit(editInfo); }
                if (e.key === 'Escape') setEditAmountIdx(null);
              }}
              onBlur={() => applyAmountEdit(editInfo)}
              aria-label={`כמות ${name}`}
            />
          );
        }
        // Each number is handled separately, so ranges like "2-3" become "4-6" when doubled
        return (
          <>
            {approx && <span className="amount-scaled">כ-</span>}
            <span
              className={`amount-ltr${editable ? ' amount-editable' : ''}`}
              style={{ direction: 'ltr', display: 'inline-block' }}
              title={editable ? 'לחצו כדי לשנות את הכמות - כל המתכון יתעדכן' : undefined}
              onClick={editable ? (e) => { e.preventDefault(); e.stopPropagation(); startAmountEdit(idx, shownValues[0]); } : undefined}
            >
              {isAnchor
                ? <span className="amount-scaled num-ltr">{formatAmountToFraction(anchor.have)}</span>
                : renderNumbers(amountRaw, { formatAll: true, mult: scale * ratio, unitWord: roundWord })}
            </span>
          </>
        );
      } catch (err) {
        return amountRaw;
      }
    })();

    return (
      <span>
        {!OMIT_AMOUNT_UNITS.includes(unit) && amountElement && <>{amountElement}{' '}</>}
        {showUnit && <>{renderAgreed(unit, shownMax, shownUnit)}{' '}</>}
        {/* Without a shown unit the name is the counted word ("2 ביצים"), so it follows the amount too */}
        {(!showUnit && !OMIT_AMOUNT_UNITS.includes(unit)) ? renderAgreed(name, shownMax) : name}
        {/* In comments, only numbers that look like amounts are scaled (see splitNumberParts) */}
        {ing.comment ? <> {' '}({isScaled ? renderNumbers(ing.comment, { onlyWithUnit: true }) : ing.comment})</> : null}
      </span>
    );
  };

  const renderIngredients = () => {
    if (!recipe.ingredients) return null;
    if (Array.isArray(recipe.ingredients)) {
      return recipe.ingredients.map((ing, idx) => {
        if (ing.type === 'subtitle') {
          return <h4 key={idx} style={{ margin: '10px 0 5px 0', fontWeight: 'bold' }}>{ing.text}</h4>;
        } else {
          return (
            <li key={idx}>
              <input type="checkbox" id={`ingredient-${idx}`} />
              <label htmlFor={`ingredient-${idx}`}>{formatIngredient(ing, idx)}</label>
            </li>
          );
        }
      });
    } else {
      // old format, assume array of strings or objects
      return (recipe.ingredients || []).map((ing, idx) => (
        <li key={idx}>
          <input type="checkbox" id={`ingredient-${idx}`} />
          <label htmlFor={`ingredient-${idx}`}>{formatIngredient(ing)}</label>
        </li>
      ));
    }
  };

  const renderInstructions = () => {
    if (!recipe.steps) return null;
    if (Array.isArray(recipe.steps)) {
      return stepLines.map((step, idx) => parseMedia(step) ? (
        <li key={idx} className="step-media"><TutorialMedia url={step.trim()} /></li>
      ) : (
        <li key={idx}>
          <input type="checkbox" id={`step-${idx}`} />
          <label htmlFor={`step-${idx}`}>{step}</label>
        </li>
      ));
    } else {
      // old format, assume string
      return (
        <li>
          <input type="checkbox" id={`step-0`} />
          <label htmlFor={`step-0`}>{recipe.steps}</label>
        </li>
      );
    }
  };

  const handleDelete = () => {
    // Check if user can delete: owner OR admin
    if (!isOwner && !isAdmin) {
      alert('אין לך הרשאה למחוק מתכון זה');
      return;
    }

    // Confirmation dialog
    const confirm = window.confirm(
      `למחוק את ${isTutorial ? 'המדריך' : 'המתכון'} "${recipe.title}"?\nאין אפשרות לשחזר לאחר מחיקה.`
    );
    if (!confirm) return;

    if (useSupabase && supabase) {
      (async () => {
        try {
          const { error } = await supabase.from('recipes').delete().eq('id', recipe.id);
          if (error) throw error;
          removeMediaFiles(media);
          setMessage(isTutorial ? 'המדריך נמחק' : hebrew.deleteSuccess);
          setTimeout(() => navigate('/'), 800);
        } catch (err) {
          console.error('Delete error', err);
          alert('שגיאה במחיקה');
        }
      })();
      return;
    }

    const userRecipes = JSON.parse(localStorage.getItem('userRecipes') || '[]');
    // try to remove from userRecipes
    const idx = userRecipes.findIndex(r => r.id === recipe.id);
    if (idx !== -1) {
      userRecipes.splice(idx, 1);
      localStorage.setItem('userRecipes', JSON.stringify(userRecipes));
      setMessage(hebrew.deleteSuccess);
      setTimeout(() => navigate('/'), 800);
      return;
    }

    // mark built-in as deleted
    const deleted = JSON.parse(localStorage.getItem('deletedRecipes') || '[]');
    if (!deleted.includes(recipe.id)) {
      deleted.push(recipe.id);
      localStorage.setItem('deletedRecipes', JSON.stringify(deleted));
    }
    setMessage(hebrew.deleteSuccess);
    setTimeout(() => navigate('/'), 800);
  };

  const saveUpdatedRecipe = async (updated) => {
    // If Supabase is configured, persist the change to the DB
    if (useSupabase && supabase) {
      try {
        // Try updating including optional *_text fields first; if DB rejects due to missing columns, retry without them.
        const toUpdate = { ...updated };
        try {
          const { data: dbRow, error } = await supabase.from('recipes').update(toUpdate).eq('id', updated.id).select().single();
          if (error) throw error;
          const normalized = { ...dbRow, prepTime: dbRow.prep_time, cookTime: dbRow.cook_time };
          setAllRecipes([normalized]);
          return;
        } catch (innerErr) {
          const lower = (innerErr?.message || '').toLowerCase();
          const missingCols = ['cook_time_text','prep_time_text','servings_text'].filter(col => lower.includes(col));
          if (missingCols.length) {
            missingCols.forEach(c => delete toUpdate[c]);
            const { data: dbRow2, error: err2 } = await supabase.from('recipes').update(toUpdate).eq('id', updated.id).select().single();
            if (err2) throw err2;
            const normalized = { ...dbRow2, prepTime: dbRow2.prep_time, cookTime: dbRow2.cook_time };
            setAllRecipes([normalized]);
            return;
          }
          throw innerErr;
        }
      } catch (err) {
        console.error('Failed to save updated recipe to Supabase, falling back to localStorage', err);
        // fall through to localStorage fallback
      }
    }

    // LocalStorage fallback
    const userRecipes = JSON.parse(localStorage.getItem('userRecipes') || '[]');
    const idx = userRecipes.findIndex(r => r.id === updated.id);
    if (idx !== -1) {
      userRecipes[idx] = updated;
    } else {
      userRecipes.push(updated);
    }
    // Ensure updated_at exists for localStorage-saved recipes so "עריכה אחרונה" can display
    if (!updated.updated_at) {
      updated.updated_at = new Date().toISOString();
      // update stored entry as well
      const findIdx = userRecipes.findIndex(r => r.id === updated.id);
      if (findIdx !== -1) userRecipes[findIdx] = updated;
    }
    localStorage.setItem('userRecipes', JSON.stringify(userRecipes));
    const deleted = JSON.parse(localStorage.getItem('deletedRecipes') || '[]');
    // deduplicate within userRecipes only
    const seen = new Set();
    const combined = userRecipes.filter(r => {
      if (deleted.includes(r.id)) return false;
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
    setAllRecipes(combined);
  };

  const handleAddImageSuccess = () => {
    setMessage('תמונה הוספה בהצלחה');
    setTimeout(() => setMessage(''), 2000);

    // Refetch recipe images to keep in sync
    if (useSupabase && supabase) {
      (async () => {
        const { data: imgs } = await supabase
          .from('recipe_images')
          .select('*')
          .eq('recipe_id', recipeId)
          .order('created_at', { ascending: false });
        setRecipeImages(imgs || []);
      })();
    }
  };

  const handleImageDeleted = (deletedImageId) => {
    setRecipeImages(prev => prev.filter(img => img.id !== deletedImageId));
    setMessage('תמונה נמחקה בהצלחה');
    setTimeout(() => setMessage(''), 2000);
  };

  const saveReactions = (next) => {
    setReactions(next);
    localStorage.setItem('recipeReactions', JSON.stringify(next));
  };

  const handleReaction = async () => {
    try {
      const likedKey = 'liked_' + recipe.id;
      const currentlyLiked = !!localStorage.getItem(likedKey);
      if (useSupabase && supabase) {
        const { data: row, error: rowErr } = await supabase.from('reactions').select('*').eq('recipe_id', recipe.id).single();
        if (rowErr && rowErr.code !== 'PGRST116') { /* ignore not found */ }
        const currentLikes = row?.likes || 0;
        const nextLikes = currentlyLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1;
        const upsert = { recipe_id: recipe.id, likes: nextLikes };
        const { error: upErr } = await supabase.from('reactions').upsert(upsert, { onConflict: ['recipe_id'] });
        if (upErr) throw upErr;
        if (currentlyLiked) localStorage.removeItem(likedKey); else localStorage.setItem(likedKey, '1');
        const next = { ...(reactions || {}) };
        next[recipe.id] = { likes: nextLikes, liked: !currentlyLiked };
        saveReactions(next);
        return;
      }

      const cur = JSON.parse(localStorage.getItem('recipeReactions') || '{}');
      const entry = cur[recipe.id] || { likes: 0 };
      if (entry.liked) {
        entry.likes = Math.max(0, entry.likes - 1);
        entry.liked = false;
      } else {
        entry.likes = (entry.likes || 0) + 1;
        entry.liked = true;
      }
      cur[recipe.id] = entry;
      saveReactions(cur);
    } catch (err) {
      console.error('Reaction error', err);
    }
  };

  // Helper: detect if a string looks like an image URL (Supabase public URL, http(s), data:, or common image extensions)
  const isImageUrl = (s) => {
    if (!s || typeof s !== 'string') return false;
    // Accept absolute http(s), data: URIs, Supabase public-storage paths, or common image extensions.
    return /^(https?:\/\/)/.test(s) || s.startsWith('data:') || s.startsWith('/storage/v1/object/public/') || /\.(jpg|jpeg|png|gif|webp|avif|svg)(\?.*)?$/i.test(s);
  };

  const titleName = splitTitleEmoji(recipe.title).name;
  const formatDate = (iso) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    } catch (err) {
      return '';
    }
  };

  return (
    <div className="recipe-detail">
      <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: 8 }}>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
        {user && (isOwner || isAdminUser(user)) && (
          <>
            <button className="delete-button" onClick={handleDelete}>{isTutorial ? 'מחיקת מדריך' : hebrew.deleteRecipe}</button>
            <button style={{ marginLeft: 8 }} className="edit-button" onClick={() => setIsEditing(true)}>עריכה</button>
          </>
        )}
      </div>

      {message && <div className="success-message">{message}</div>}

      <div className="recipe-header">
        <div className="recipe-title-section">
          <div className="large-image">
            {recipeImages.length > 0 ? (
              <img src={recipeImages[0].image_url} alt={recipe.title} style={{ maxWidth: 300, borderRadius: 10 }} />
            ) : isImageUrl(recipe.image) ? (
              <img src={recipe.image} alt={recipe.title} style={{ maxWidth: 300, borderRadius: 10 }} />
            ) : null}
          </div>

          <h1>
            {titleName}
          </h1>
          <div
            style={{
              fontSize: 12,
              color: '#666',
              marginTop: 6,
              marginBottom: 8,
              direction: 'rtl',
              textAlign: 'right'
            }}
          >
           העלאה: {recipe.uploader_name || recipe.proposerName || recipe.display_name || 'משתמש'} {formatDate(recipe.created_at)}{recipe.updated_at && recipe.updated_at !== recipe.created_at ? ` | עריכה אחרונה ${formatDate(recipe.updated_at)}` : ''}
          </div>

          {isEditing && (
            <AddRecipe
              editMode={true}
              initialData={recipe}
              onSave={handleEditSave}
              onCancel={() => setIsEditing(false)}
              onRecipeAdded={() => {}}
              recipes={allRecipes}
              user={user}
              displayName={displayName}
              userLoading={false}
            />
          )}

          <p className="recipe-description">{recipe.description}</p>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <button onClick={() => handleReaction()} className="reaction-button" data-liked={reactions[recipe.id]?.liked ? 'true' : undefined}><Icon name="heart" /> { (reactions[recipe.id] && reactions[recipe.id].likes) || 0 }</button>
        {views != null && (
          <span className="view-count" title="צפיות" aria-label={`${views} צפיות`}><Icon name="eye" /> {views}</span>
        )}
        <a
          className="reaction-button"
          href={whatsappShareUrl(recipe.id, titleName, sharePage)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => logShare(recipe.id)}
        ><Icon name="share" /> שיתוף בוואטסאפ</a>
      </div>

      {(() => {
        // Times, servings and source are optional: show only what was filled in.
        const prepText = (recipe.prep_time_text && recipe.prep_time_text.trim()) ? recipe.prep_time_text : formatMinutesHebrew(recipe.prepTime ?? recipe.prep_time);
        const cookText = (recipe.cook_time_text && recipe.cook_time_text.trim()) ? recipe.cook_time_text : formatMinutesHebrew(recipe.cookTime ?? recipe.cook_time);
        const servingsRaw = (recipe.servings_text && recipe.servings_text.trim()) ? recipe.servings_text : recipe.servings;
        const difficultyText = recipe.difficulty === 'easy' ? 'קל' : recipe.difficulty === 'medium' ? 'בינוני' : recipe.difficulty === 'hard' ? 'קשה' : recipe.difficulty;
        return (
          <div className="recipe-info">
            {prepText && (
              <div className="info-item">
                <strong><Icon name="clock" className="tint-accent" /> {hebrew.prepTimeLabel}</strong>
                <p>{prepText}</p>
              </div>
            )}
            {cookText && (
              <div className="info-item">
                <strong><Icon name="flame" className="tint-sun" /> {hebrew.cookTime}</strong>
                <p>{cookText}</p>
              </div>
            )}
            {servingsRaw != null && String(servingsRaw).trim() !== '' && (
              <div className="info-item">
                <strong><Icon name="users" className="tint-pink" /> {hebrew.servings}</strong>
                <p>{(() => {
                  if (!isScaled) return servingsRaw;
                  // Scale when servings starts with a number ("4", "4-6", "12 עוגיות"), but not pan sizes ("26 ס״מ")
                  const str = String(servingsRaw).trim();
                  if (!/^\d/.test(str) || /ס["״']?מ/.test(str)) return servingsRaw;
                  return renderNumbers(str);
                })()}</p>
              </div>
            )}
            {difficultyText && !(isTutorial && !hasIngredients) && (
              <div className="info-item">
                <strong><Icon name="chart" className="tint-brown" /> {hebrew.difficulty}</strong>
                <p>{difficultyText}</p>
              </div>
            )}
          </div>
        );
      })()}

      {Array.isArray(recipe.tags) && recipe.tags.length > 0 && (
        <div style={{ marginTop: 8, marginBottom: 6, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {recipe.tags.map((t, idx) => (
            <span key={idx} style={{ background: 'var(--chip-bg)', padding: '6px 8px', borderRadius: 999, fontSize: 13, border: '1px solid var(--muted-border)' }}>{t}</span>
          ))}
        </div>
      )}

      {recipe.source ? (
        <>
          <div style={{ marginTop: 8, marginBottom: 12, direction: 'rtl', textAlign: 'right' }}>
            <strong style={{ display: 'block', marginBottom: 4 }}>מקור</strong>
            <div style={{ color: '#333', wordBreak: 'break-word' }}>
              {(() => {
                const s = recipe.source;
                // If stored as JSON { text, url }
                try {
                  if (typeof s === 'string' && s.trim().startsWith('{')) {
                    const parsed = JSON.parse(s);
                    if (parsed && parsed.url) {
                      const text = parsed.text || parsed.url;
                      return (<a href={parsed.url} target="_blank" rel="noopener noreferrer">{text}</a>);
                    }
                  }
                } catch (err) {
                  // fall through to other handlers
                }

                if (typeof s === 'string' && /https?:\/\//.test(s)) {
                  try {
                    const u = new URL(s.trim());
                    const first = (u.hostname || '').replace(/^www\./i, '').split('.')[0];
                    const pretty = decodeURIComponent(first) || s;
                    return (<a href={s} target="_blank" rel="noopener noreferrer">{pretty}</a>);
                  } catch (err) {
                    return s;
                  }
                }

                // fallback: render as plain text
                return s;
              })()}
            </div>
          </div>
        </>
      ) : null}

      {leadMedia.length > 0 && (
        <div className="video-list">{leadMedia.map((url, i) => <TutorialMedia key={i} url={url} alt={titleName} />)}</div>
      )}

      {/* The first ticked ingredient or step counts as "cooked it" on the stats page */}
      <div className={`recipe-content${isTutorial && !hasIngredients ? ' recipe-content--single' : ''}`} onChange={(e) => { if (e.target.type === 'checkbox' && e.target.checked) logCooked(recipe.id); }}>
        {(!isTutorial || hasIngredients) && (
        <div className="ingredients-section">
          <h2><Icon name="basket" className="tint-accent" /> {hebrew.ingredients}</h2>
          <div className="scale-controls">
            <span className="scale-label">כמות:</span>
            <button type="button" className={`scale-btn${Math.abs(scale - 0.5) < 1e-9 ? ' active' : ''}`} onClick={() => setPresetScale(0.5)}>חצי</button>
            <button type="button" className={`scale-btn${!isScaled ? ' active' : ''}`} onClick={() => setPresetScale(1)}>רגיל</button>
            <button type="button" className={`scale-btn${Math.abs(scale - 2) < 1e-9 ? ' active' : ''}`} onClick={() => setPresetScale(2)}>כפול</button>
            <span className="scale-custom">
              <span>פי</span>
              <input
                type="text"
                inputMode="decimal"
                value={scaleInput}
                placeholder="1.5"
                onChange={(e) => setScaleInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') applyCustomScale(); }}
                aria-label="מכפיל כמות"
              />
              <button type="button" className="scale-btn" onClick={applyCustomScale}>החל</button>
            </span>
            <span className="scale-hint">או שנות כמות של מצרך אחד ושאר המתכון יעודכן בהתאם</span>
            {isScaled && (
              <span className="scale-note">
                הכמויות מוכפלות ב-<span className="amount-scaled" style={{ direction: 'ltr', display: 'inline-block' }}>{formatFactor(scale)}</span>
                {scaleByLabel && <> (לפי <span className="num-ltr">{formatAmountToFraction(scaleByLabel.have)}</span> {scaleByLabel.label})</>}
              </span>
            )}
          </div>
          <div className="ingredients-list">
            {renderIngredients()}
          </div>
        </div>
        )}

        {asArticle ? <TutorialBody lines={stepLines} /> : (
        <div className="instructions-section">
          <h2><Icon name="chefHat" className="tint-accent" /> {hebrew.instructions}</h2>
          <ol className="instructions-list">
            {renderInstructions()}
          </ol>
        </div>
        )}
      </div>

      {/* Full image gallery at bottom */}
      <ImageGallery
        images={recipeImages}
        recipeId={recipeId}
        user={user}
        onImageDeleted={handleImageDeleted}
      />

      {/* Bottom of the recipe: share a photo, suggest a fix */}
      <div className="recipe-extras">
        <div className="extra-card">
          <div className="extra-head">
            <span className="extra-badge extra-badge--pink"><Icon name="camera" /></span>
            <div>
              <h3>{isTutorial && !hasIngredients ? 'יש לך תמונה שמתאימה למדריך?' : 'הכנת את המתכון?'}</h3>
              <p>{isTutorial && !hasIngredients ? 'אפשר להוסיף אותה כאן' : 'כאן אפשר להשוויץ עם תמונה'}</p>
            </div>
          </div>
          {!user && familyKey ? (
            <FamilyPhotoUpload
              recipeId={recipeId}
              recipeTitle={recipe.title}
              familyKey={familyKey}
              onKeyRejected={() => setFamilyKey(null)}
              label="העלאת תמונה"
            />
          ) : (
            <ImageUploader
              label="העלאת תמונה"
              recipeId={recipeId}
              currentImageCount={recipeImages.length}
              maxImages={MAX_IMAGES}
              onImageAdded={handleAddImageSuccess}
              user={user}
              displayName={displayName}
              disabled={recipeImages.length >= MAX_IMAGES}
            />
          )}
        </div>

        {/* Free-text correction, sent to the admin inbox (for family members who can't edit directly) */}
        {familyKey && !isOwner && !isAdmin && (
          <div className="extra-card">
            <div className="extra-head">
              <span className="extra-badge"><Icon name="pencil" /></span>
              <div>
                <h3>משהו לא מדויק או חסר?</h3>
                <p>אפשר להציע תיקון או תוספת</p>
              </div>
            </div>
            <FamilyEditSuggestion
              recipeId={recipeId}
              recipeTitle={recipe.title}
              familyKey={familyKey}
              onKeyRejected={() => setFamilyKey(null)}
              label="הצעת תיקון"
            />
          </div>
        )}
      </div>
    </div>
  );
}
