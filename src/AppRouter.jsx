import React from 'react';
import { HashRouter, Routes, Route, useParams } from 'react-router-dom';
import App from './App';
import RecipeList from './components/RecipeList';
import RecipeDetail from './components/RecipeDetail';
import QuickSubmit from './components/QuickSubmit';
import SubmissionsInbox from './components/SubmissionsInbox';
import SiteStats from './components/SiteStats';

function RecipeDetailWithParams(props) {
  const { id } = useParams();
  return <RecipeDetail recipeId={id} {...props} />;
}

export default function AppRouter(props) {
  return (
    <HashRouter>
      <App>
        <Routes>
          <Route path="/" element={<RecipeList {...props} />} />
          <Route path="/recipe/:id" element={<RecipeDetailWithParams {...props} />} />
          <Route path="/send" element={<QuickSubmit {...props} />} />
          <Route path="/inbox" element={<SubmissionsInbox {...props} />} />
          <Route path="/stats" element={<SiteStats {...props} />} />
        </Routes>
      </App>
    </HashRouter>
  );
}
