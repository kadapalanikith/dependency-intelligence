import type { Type } from '@nestjs/common';
import { ContactModule } from './contact/contact.module.js';
import { DependenciesModule } from './dependencies/dependencies.module.js';
import { GitHubModule } from './github/github.module.js';
import { IntelligenceModule } from './intelligence/intelligence.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { ServicesModule } from './services/services.module.js';

/** Business-capability modules. */
export const FEATURE_MODULES: Type[] = [ProjectsModule, DependenciesModule, ServicesModule, IntelligenceModule, GitHubModule, NotificationsModule, ContactModule];
