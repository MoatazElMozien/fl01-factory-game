# FL-01 Factory: list for the Unity (v2) version

Things noticed in the three.js v1 that are better fixed properly in Unity.

## Characters
- **Neck / head alignment at the bench.** The bench pose in v1 is procedural (two-bone arm IK plus a spine, neck and head tilt laid over the idle clip). The neck still doesn't line up perfectly with the head on some characters. In Unity: use Animation Rigging (Multi-Aim constraint for the head, Two Bone IK for the arms) on a humanoid avatar, or proper mocap clips for bench assembly.
- Some characters show a little hair under the hard hat; use a hair-cap variant or blend shapes under the hat.
- Clothing is recoloured in a shader over the Mixamo clothes; in Unity use a real coverall mesh with a proper hi-vis material.
