# Transfer Portal Announcement Generator

## Overview

This is a web application that generates emotional and professional college football transfer portal announcements. Users provide a player name and optional details, and the system uses AI to generate both custom announcement text and a matching image. The application is themed around Iowa State University with Cardinal and Gold colors.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript, using Vite as the build tool
- **Routing**: Wouter for lightweight client-side routing
- **State Management**: TanStack React Query for server state and data fetching
- **UI Components**: shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with custom Iowa State color theme (Cardinal #C8102E, Gold #F1BE48)
- **Animations**: Framer Motion for smooth transitions and Typewriter effect for streaming text
- **Fonts**: Teko (display) and Montserrat (body) from Google Fonts

### Backend Architecture
- **Framework**: Express.js with TypeScript
- **API Design**: RESTful endpoints defined in `shared/routes.ts` with Zod validation
- **Build System**: ESBuild for server bundling, Vite for client bundling
- **Development**: Hot module replacement via Vite middleware in development mode

### Data Storage
- **Database**: PostgreSQL with Drizzle ORM
- **Schema Location**: `shared/schema.ts` contains the database models
- **Migrations**: Drizzle Kit manages migrations in `./migrations` directory
- **Main Tables**: 
  - `announcements` - stores player name, inclusion text, generated text, and image URL
  - `conversations` and `messages` - for chat functionality (in shared/models/chat.ts)

### AI Integrations
- **Text Generation**: OpenAI API (GPT models) via Replit AI Integrations for announcement text
- **Image Generation**: Google Gemini API via Replit AI Integrations for announcement graphics
- **Integration Location**: `server/replit_integrations/` contains modular AI service clients

### Project Structure
```
client/           # React frontend
  src/
    components/ui/  # shadcn/ui components
    hooks/          # Custom React hooks
    pages/          # Page components
    lib/            # Utility functions
server/           # Express backend
  replit_integrations/  # AI service modules (chat, image, batch)
shared/           # Shared code between client and server
  schema.ts       # Database schema
  routes.ts       # API route definitions
```

## External Dependencies

### AI Services (via Replit AI Integrations)
- **OpenAI**: Text generation for announcement content
  - Configured via `AI_INTEGRATIONS_OPENAI_API_KEY` and `AI_INTEGRATIONS_OPENAI_BASE_URL`
- **Google Gemini**: Image generation for announcement graphics
  - Configured via `AI_INTEGRATIONS_GEMINI_API_KEY` and `AI_INTEGRATIONS_GEMINI_BASE_URL`

### Database
- **PostgreSQL**: Primary data store, connection via `DATABASE_URL` environment variable
- **Session Storage**: connect-pg-simple for PostgreSQL-backed sessions

### Key NPM Packages
- `drizzle-orm` / `drizzle-kit`: Database ORM and migration tooling
- `@tanstack/react-query`: Server state management
- `framer-motion`: Animation library
- `typewriter-effect`: Text streaming effects
- `zod`: Runtime type validation for API contracts