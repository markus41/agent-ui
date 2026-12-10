import { css } from 'lit';

export const builderMotion = css`
  [data-builder-motion='inspector'] {
    transition:
      opacity var(--aui-dur-base, 220ms) var(--aui-ease-entrance, cubic-bezier(0, 0, 0, 1)),
      translate var(--aui-dur-base, 220ms) var(--aui-ease-entrance, cubic-bezier(0, 0, 0, 1));
  }

  @starting-style {
    [data-builder-motion='inspector'] {
      opacity: 0;
      translate: var(--aui-space-1, 4px) 0;
    }
  }

  [data-builder-motion='receipt'] {
    transition: color var(--aui-dur-fast, 140ms) var(--aui-ease-standard, cubic-bezier(0.2, 0, 0, 1));
  }

  @media (prefers-reduced-motion: reduce) {
    [data-builder-motion] {
      transition: none;
    }
  }
`;
