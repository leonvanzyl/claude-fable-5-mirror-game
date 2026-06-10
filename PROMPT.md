You are Claude Fable 5 running inside Claude Code.

We are going to test your ability to handle a genuinely complex agentic coding task. This is not a toy CRUD app, dashboard, todo app, or basic game demo.

Your task is to design a complete implementation plan for a browser-based mini game engine and playable demo game called **MirrorForge**.

The project should demonstrate whether an advanced coding agent can reason through architecture, graphics programming, browser APIs, shader programming, performance constraints, and gameplay systems.

You are currently in **planning mode only**.

Do not write implementation code yet.

Your job is to think deeply, ask the right architectural questions internally, make reasonable assumptions, decide on the best technical approach, and produce a detailed implementation plan that can later be executed step by step.

---

# Project Concept

Build **MirrorForge**, a browser-based rendering/game-engine demo where the player solves a reflection-based light puzzle.

The final demo should run in the browser and show a visually impressive scene involving:

- reflective or mirror-like surfaces
- light beams or ray-traced light paths
- metallic/glossy materials
- a playable puzzle mechanic
- a small custom engine layer
- a polished visual demo scene
- browser-based real-time interaction

The goal is not to build a full Unity/Unreal competitor.

The goal is to build a **serious vertical slice** that proves the engine can render a complex interactive scene and support a small game on top of it.

---

# Important Constraints

You must decide the best tech stack, but you must justify the decision.

The project should preferably be browser-native and use modern web graphics technology.

Strongly consider:

- TypeScript
- Vite or another fast browser build system
- WebGPU
- WGSL shaders
- HTML canvas
- minimal dependencies
- custom rendering pipeline
- custom engine abstractions

You may recommend helper libraries only if they make sense, but you must be careful not to hide the interesting engineering work behind a full game engine or rendering engine.

Avoid simply wrapping Three.js, Babylon.js, PlayCanvas, Unity WebGL, or a complete existing game engine unless you can strongly justify why that is necessary.

The spirit of this challenge is to build enough of the rendering/game system ourselves to make this a meaningful test of agentic coding ability.

---

# Core Challenge

Design a browser-based mini engine that can support a reflection/light puzzle game.

The engine should include, where appropriate:

- rendering system
- shader system
- camera system
- scene representation
- entity or object system
- material system
- input system
- game loop
- level format
- simple physics/collision/picking
- debug overlay
- performance monitoring
- asset or procedural geometry support
- visual verification approach

The demo game should include:

- player or camera movement
- a small level
- mirrors or reflective surfaces
- light beams or rays
- goal/receiver objects
- a win condition
- reset/restart
- at least one polished playable puzzle
- clear visual feedback when light hits the target

---

# Rendering Ambition

The project must include a visually meaningful reflection/ray effect.

You must evaluate and choose the best rendering approach.

Possible approaches include:

1. WebGPU rasterization with reflection approximation
2. WebGPU compute-shader ray tracing
3. Progressive path tracing in WebGPU
4. Ray marching signed distance fields
5. Hybrid rasterization + ray-traced reflections
6. 2D/2.5D light-beam simulation with physically accurate reflection rules
7. WebGL fallback if WebGPU is too risky, but only if justified

You must explain the tradeoffs between these approaches.

The final design should be ambitious enough to be impressive, but realistic enough to build and debug in an agentic coding session.

Be honest about what WebGPU can and cannot do in the browser. Do not claim hardware RTX-style ray tracing unless the browser stack actually supports that directly. If using “ray tracing,” clarify whether this is compute-shader ray tracing, path tracing, ray marching, screen-space reflection, or light-beam simulation.

---

# Math and Science Requirements

Your plan must include the core math and science needed to build this system.

At minimum, cover these areas:

## 1. Coordinate Systems

Explain which coordinate spaces the engine will use:

- object/local space
- world space
- view/camera space
- clip space
- normalized device coordinates
- screen space

Explain how objects move through these spaces.

Include the role of:

- vectors
- matrices
- homogeneous coordinates
- model matrices
- view matrices
- projection matrices
- inverse view-projection matrices

Explain how these are used for rendering and ray generation.

## 2. Camera Model

Define the camera model.

Include:

- position
- orientation
- forward/right/up vectors
- field of view
- aspect ratio
- near/far planes
- perspective projection
- ray generation from screen coordinates

If using a ray-traced or path-traced approach, explain how primary rays are generated from the camera.

Use the ray equation:

P(t) = O + tD

Where:

- O is ray origin
- D is normalized ray direction
- t is distance along the ray

## 3. Ray/Object Intersections

Explain which primitive types the renderer/game uses.

Possible primitives:

- planes
- spheres
- boxes
- triangles
- rectangles/quads
- signed distance fields

For the selected approach, define how ray intersections are calculated.

Consider including:

- ray-plane intersection
- ray-sphere intersection
- ray-AABB intersection using slab method
- ray-triangle intersection if mesh geometry is used
- normal calculation at hit point
- nearest-hit selection
- max ray distance
- epsilon offsets to avoid self-intersection

## 4. Reflection Physics

The game revolves around reflection.

Explain the law of reflection:

- angle of incidence equals angle of reflection

Use the reflection formula:

R = D - 2 _ dot(D, N) _ N

Where:

- D is the incoming ray direction
- N is the surface normal
- R is the reflected ray direction

Explain how this applies to:

- mirror surfaces
- metallic surfaces
- light beams
- player-visible reflections
- puzzle mechanics

Define how many reflection bounces the system should support.

For example:

- 1 bounce for basic mirror reflection
- 2-4 bounces for puzzle beams
- progressive accumulation for visual path tracing if selected

## 5. Lighting Model

Define the lighting model.

At minimum, consider:

- ambient light
- directional light
- point light
- emissive objects
- light beams
- physically inspired falloff
- diffuse reflection
- specular reflection

If using physically based rendering concepts, explain:

- Lambertian diffuse reflection
- specular reflection
- roughness
- metallic factor
- Fresnel effect
- energy conservation

Include Schlick Fresnel approximation if useful:

F = F0 + (1 - F0) \* (1 - cosTheta)^5

Explain whether this will be implemented fully, approximated, or deferred.

## 6. Rendering Equation / Path Tracing

If you recommend path tracing or progressive ray tracing, explain the simplified rendering equation:

Outgoing light = emitted light + reflected incoming light integrated over the hemisphere.

Explain the practical approximation:

- sample rays
- accumulate samples over frames
- average results
- reset accumulation when camera or scene changes
- limit bounce depth
- use random sampling or deterministic sampling
- reduce noise with more samples
- trade quality for speed

Discuss whether Monte Carlo sampling is appropriate for this project.

If the final recommendation is not full path tracing, explain why.

## 7. Gameplay Ray Simulation

Separate visual ray tracing from gameplay ray simulation.

The game may need deterministic light beams for puzzle logic.

Explain how to simulate gameplay beams:

- start at emitter position
- cast ray into scene
- find nearest mirror or obstacle
- reflect from mirror normal
- continue for max bounce count
- detect receiver/goal intersections
- draw beam segments
- trigger solved state when receiver is hit

This system must be stable, deterministic, and easy to debug.

The visual renderer may be more approximate, but the gameplay beam simulation should be predictable.

## 8. Performance Constraints

Define realistic browser performance constraints.

Consider:

- target FPS
- canvas resolution
- device pixel ratio
- GPU buffer sizes
- shader complexity
- number of primitives
- number of bounces
- number of samples per frame
- progressive accumulation
- resolution scaling
- debug/performance overlay

Explain how the engine will avoid becoming too slow.

Include fallback strategies:

- lower internal render resolution
- cap ray bounces
- cap object count
- switch between quality/performance modes
- pause accumulation when idle
- reset accumulation on camera movement
- disable expensive effects on unsupported devices

## 9. WebGPU / Shader Architecture

If WebGPU is selected, explain the WebGPU architecture.

Include:

- adapter
- device
- canvas context
- swap chain / canvas configuration
- render pipelines
- compute pipelines
- bind groups
- buffers
- textures
- uniforms
- storage buffers
- WGSL shader modules
- render passes
- compute passes
- command encoders
- queue submission

Explain what data lives on CPU vs GPU.

Define the shape of scene data sent to shaders.

Possible GPU-side data:

- camera uniform
- frame uniform
- material buffer
- object buffer
- primitive buffer
- light buffer
- accumulation texture
- output texture
- random seed / frame counter

## 10. Engine Architecture

Design a clean architecture.

Consider modules like:

- Engine
- Renderer
- WebGPUDeviceManager
- ShaderManager
- PipelineManager
- Scene
- Entity
- Component
- Transform
- Camera
- Material
- Geometry
- Light
- InputManager
- GameLoop
- LevelLoader
- BeamSimulator
- CollisionSystem
- DebugOverlay
- PerformanceMonitor
- GameState
- PuzzleSystem

You must decide whether to use:

- a simple scene graph
- a lightweight entity-component system
- plain object registries
- another architecture

Justify the choice.

The system should be complex enough to be impressive but not so abstract that it delays the demo.

## 11. Level Format

Design a level format for the demo.

The level should define:

- camera start
- player start
- lights/emitters
- mirrors
- walls
- obstacles
- goal receiver
- decorative reflective objects
- materials
- puzzle rules

The level format can be JSON, TypeScript config, or another simple format.

The format should make it easy to build one strong demo level.

## 12. Game Design

Design the actual playable demo.

The game should be understandable within 10 seconds.

Possible concept:

The player is inside a reflective chamber. A light emitter fires a beam. The player must rotate or reposition mirrors so the beam reaches a receiver. When the receiver is hit, the door opens or the level is completed.

The demo should include:

- title/start screen or simple overlay
- controls
- one room/chamber
- light emitter
- at least two mirror surfaces
- obstacles/walls
- receiver/target
- visual feedback
- win state
- restart button

The gameplay can be simple, but the rendering and architecture should be serious.

## 13. Debugging and Verification

The project must include proof that the system works.

Plan for:

- running the dev server
- checking browser console errors
- validating WebGPU availability
- rendering a basic triangle or clear screen first
- adding camera
- adding primitives
- adding materials
- adding reflections
- adding beam simulation
- adding gameplay
- adding polish
- checking performance
- verifying puzzle win condition

Include a staged implementation plan where each milestone has a visible result.

For example:

Milestone 1: WebGPU initializes and clears canvas
Milestone 2: Camera and scene render basic geometry
Milestone 3: Materials and lighting render correctly
Milestone 4: Mirror/reflection effect works
Milestone 5: Beam simulation works
Milestone 6: Playable puzzle works
Milestone 7: Debug overlay and performance mode
Milestone 8: Polish and final demo

## 14. Testing Strategy

Define a practical testing strategy.

Include:

- unit tests for vector math
- unit tests for ray reflection
- unit tests for ray/object intersection
- unit tests for beam bounce logic
- simple browser smoke test
- manual visual checklist
- performance checklist

If automated visual testing is too heavy, explain what manual proof will be used.

## 15. Risk Analysis

Identify the hardest parts of the project.

At minimum, consider risks around:

- WebGPU browser support
- WGSL shader bugs
- performance issues
- path tracing noise
- too much architectural complexity
- agent losing context
- debugging GPU code
- visual output being unimpressive
- gameplay being too complicated
- scope creep

For each risk, give a mitigation.

## 16. Agentic Workflow Requirements

This project must be built using an agentic coding workflow.

Use the RAMP framework:

R = Rules
A = Augment
M = Map
P = Proof

Apply it like this:

## Rules

Define what rules should go into the project’s agent instruction file.

Include rules for:

- code style
- architecture
- testing
- file organization
- shader organization
- performance
- avoiding unnecessary dependencies
- not jumping into implementation without planning
- verifying after each milestone
- summarizing changes after each milestone

## Augment

Identify what context the agent needs before building.

Examples:

- WebGPU concepts
- WGSL shader constraints
- browser compatibility notes
- math formulas
- rendering architecture
- sample level design
- expected final output
- control scheme
- acceptance criteria

## Map

Produce a detailed implementation map.

Break the work into small, ordered milestones.

Each milestone must include:

- goal
- files/modules to create or modify
- key technical decisions
- expected visible output
- tests/checks
- risks
- done criteria

## Proof

Define exactly how we will prove the project works.

Proof should include:

- commands to run
- browser checks
- screenshots or visual checks
- console checks
- FPS/performance checks
- gameplay checks
- unit test checks
- final acceptance checklist

---

# Required Output

Produce a complete planning document with the following sections:

1. Executive Summary
2. Recommended Tech Stack
3. Why This Stack Is Best
4. Alternative Approaches Considered
5. Final Rendering Approach
6. Math and Science Breakdown
7. Gameplay Design
8. Engine Architecture
9. WebGPU/WGSL Architecture
10. Data Structures
11. Level Format
12. Project Folder Structure
13. Implementation Milestones
14. Testing and Verification Strategy
15. Performance Strategy
16. Risk Analysis
17. RAMP Workflow Plan
18. Agent Rules File Draft
19. Acceptance Criteria
20. First Implementation Prompt

---

# Important Instruction

Do not write the application code yet.

This is planning mode.

Think carefully and produce a plan that is detailed enough that a coding agent can implement the project step by step without losing the architecture.

If a decision is uncertain, make the best decision, explain the tradeoff, and move forward.

The final plan should be ambitious, technically credible, and suitable for a YouTube video demonstrating Claude Fable 5’s ability to plan and execute a difficult coding task.
