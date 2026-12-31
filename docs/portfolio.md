# Freelancer portfolio

Freelancers and members with a `both` profile can add up to 12 selected projects to their profile.

Each item has:
- A title (2–100 characters).
- A description (up to 1,200 characters).
- An optional project link. Links must be HTTPS and cannot include embedded credentials.
- A display order.

Owners manage projects from their signed-in profile page. Public professional pages show project summaries and safe external links only when the profile is public. Private profiles and their portfolio entries remain visible only to the owner and appropriately privileged admins.

The first version deliberately does not accept file uploads or remotely fetch project URLs. It does not proxy external images, preventing the API from becoming an arbitrary URL fetcher. A later media-upload feature should use managed object storage, file-size/type validation, and malware scanning rather than trusting user-supplied image URLs.
