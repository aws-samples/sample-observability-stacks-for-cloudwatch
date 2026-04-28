import React from 'react';
import { ScreenName, NavigationProps } from './types.js';
import { STACKS } from './stacks.js';

import MainMenu from './screens/MainMenu.js';
import RegionSelect from './screens/RegionSelect.js';
import Deploy from './screens/Deploy.js';
import FeatureExplorerShared from './screens/shared/FeatureExplorerShared.js';
import TeardownShared from './screens/shared/TeardownShared.js';
import StackMenuShared from './screens/shared/StackMenuShared.js';
import FeatureCardShared from './screens/shared/FeatureCardShared.js';
import Status from './screens/Status.js';
import PhaseInjection from './screens/PhaseInjection.js';
import AlarmNotification from './screens/AlarmNotification.js';
import SecurityDeploy from './screens/SecurityDeploy.js';
import SecurityPhaseInjection from './screens/SecurityPhaseInjection.js';
import AgenticaiDeploy from './screens/AgenticaiDeploy.js';
import AgenticaiInvokeAgent from './screens/AgenticaiInvokeAgent.js';

interface ScreenRouterProps extends NavigationProps {
  screen: ScreenName;
  featureIndex?: number;
  onSelectFeature?: (index: number) => void;
}

const screenComponents: Record<string, React.ComponentType<NavigationProps>> = {
  main_menu: MainMenu,
  deploy: Deploy,
  status: Status,
  phase_injection: PhaseInjection,
  alarm_notification: AlarmNotification,
  security_deploy: SecurityDeploy,
  security_phase_injection: SecurityPhaseInjection,
  agenticai_deploy: AgenticaiDeploy,
  agenticai_invoke_agent: AgenticaiInvokeAgent,
};

export default function ScreenRouter({ screen, navigate, featureIndex, onSelectFeature }: ScreenRouterProps) {
  const ScreenComponent = screenComponents[screen] ?? MainMenu;

  // Stack menus — driven by per-stack StackMenuConfig.
  if (screen === 'ecommerce_menu') {
    return <StackMenuShared navigate={navigate} config={STACKS.ecommerce.menu} />;
  }
  if (screen === 'security_menu') {
    return <StackMenuShared navigate={navigate} config={STACKS.security.menu} />;
  }
  if (screen === 'agenticai_menu') {
    return <StackMenuShared navigate={navigate} config={STACKS.agenticai.menu} />;
  }

  // Region selection screen — reads state.pending_region_stack to know which stack.
  if (screen === 'region_select') {
    return <RegionSelect navigate={navigate} />;
  }

  // Feature cards — driven by per-stack FeatureCardConfig.
  if (screen === 'feature_card') {
    return <FeatureCardShared navigate={navigate} featureIndex={featureIndex} config={STACKS.ecommerce.featureCard} />;
  }
  if (screen === 'security_feature_card') {
    return <FeatureCardShared navigate={navigate} featureIndex={featureIndex} config={STACKS.security.featureCard} />;
  }
  if (screen === 'agenticai_feature_card') {
    return <FeatureCardShared navigate={navigate} featureIndex={featureIndex} config={STACKS.agenticai.featureCard} />;
  }

  // Feature explorers — driven by per-stack FeatureExplorerConfig.
  if (screen === 'feature_explorer') {
    return (
      <FeatureExplorerShared
        navigate={navigate}
        onSelectFeature={onSelectFeature}
        config={STACKS.ecommerce.featureExplorer}
      />
    );
  }
  if (screen === 'security_feature_explorer') {
    return (
      <FeatureExplorerShared
        navigate={navigate}
        onSelectFeature={onSelectFeature}
        config={STACKS.security.featureExplorer}
      />
    );
  }
  if (screen === 'agenticai_feature_explorer') {
    return (
      <FeatureExplorerShared
        navigate={navigate}
        onSelectFeature={onSelectFeature}
        config={STACKS.agenticai.featureExplorer}
      />
    );
  }

  // Teardowns — driven by per-stack TeardownConfig.
  if (screen === 'teardown') {
    return <TeardownShared navigate={navigate} config={STACKS.ecommerce.teardown} />;
  }
  if (screen === 'security_teardown') {
    return <TeardownShared navigate={navigate} config={STACKS.security.teardown} />;
  }
  if (screen === 'agenticai_teardown') {
    return <TeardownShared navigate={navigate} config={STACKS.agenticai.teardown} />;
  }

  return <ScreenComponent navigate={navigate} />;
}
